import {
  computed,
  DestroyRef,
  Injectable,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  EMPTY,
  Observable,
  catchError,
  exhaustMap,
  firstValueFrom,
  map,
  tap,
} from 'rxjs';

import { ApiClient, ApiFailure, Response } from './api-client';
import { Api } from './api.types';
import { BrowserPage } from './browser-page';
import { EXPIRED_KEY, RETURN_KEY, returnAddressFrom } from './return-address';
import { KeptRollCalls } from './kept-roll-calls';
import { ProviderExit } from './providers';
import { SharedComputer } from './shared-computer';

type OpenSession = Response<'sign_in.show'>;
export type SignedInAccount = Extract<OpenSession, { step: 'done' }>;

/** Space of the person that this way in does not open */
export type Elsewhere = SignedInAccount['elsewhere'][number];
export const CHANNEL_NAME = 'gadia-session';

const IDLE_CHECK_MS = 30_000;

/** Longest wait before leaving the page */
const PATIENCE_MS = 1_000;

/** Who is signed in, or the step that is missing, said to the other tabs */
export interface SessionNews {
  login: string | null;
}

const dayOfDevice = () => new Date().toLocaleDateString('sv');

const nameOf = (session: OpenSession | null) =>
  session?.step === 'done' ? session.login : (session?.step ?? null);

/**
 * The person signed in on this browser. The cookie cannot be read here: only the API knows.
 * Each end of session loads the page again, so that nothing of this person stays in memory.
 */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly api = inject(ApiClient);
  private readonly page = inject(BrowserPage);
  private readonly router = inject(Router);
  private readonly shared = inject(SharedComputer);
  private readonly kept = inject(KeptRollCalls);
  private readonly exit = inject(ProviderExit);
  private readonly channel = new BroadcastChannel(CHANNEL_NAME);

  private readonly current = signal<OpenSession | null>(null);

  /** Null without any session */
  readonly step = computed(() => this.current()?.step ?? null);

  /** Only known once every step is done */
  readonly account = computed<SignedInAccount | null>(() => {
    const session = this.current();
    return session?.step === 'done' ? session : null;
  });

  readonly elsewhere = computed<Elsewhere[]>(() => {
    const session = this.current();
    return session && 'elsewhere' in session ? session.elsewhere : [];
  });

  /** Nobody has said yet whether this browser is on a personal device */
  readonly asksDevice = computed(() => this.account()?.asksDevice ?? false);
  private readonly progress = signal<
    'loading' | 'ready' | 'unavailable' | 'leaving'
  >('loading');
  readonly state = this.progress.asReadonly();

  private readonly offline = signal(false);

  /** The server did not answer at the start: the person only has the roll calls of the day */
  readonly isOffline = this.offline.asReadonly();

  constructor() {
    const ended = this.api.signedOut.subscribe(() => this.expire());
    ended.add(this.api.stepMissing.subscribe(() => this.startAgain()));
    ended.add(
      this.api.rightMissing
        .pipe(exhaustMap(() => this.refresh().pipe(catchError(() => EMPTY))))
        .subscribe(),
    );
    ended.add(this.api.answered.subscribe(() => this.shared.extend()));
    const watch = () => {
      if (this.current() && this.shared.isOver()) this.hide('/connexion');
    };
    const timer = setInterval(watch, IDLE_CHECK_MS);
    document.addEventListener('visibilitychange', watch);
    this.channel.onmessage = ({ data }: MessageEvent<SessionNews>) => {
      if (data.login !== nameOf(this.current())) this.startAgain();
    };
    const restored = ({ persisted }: PageTransitionEvent) => {
      if (persisted) this.startAgain();
    };
    window.addEventListener('pageshow', restored);
    inject(DestroyRef).onDestroy(() => {
      ended.unsubscribe();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', watch);
      this.channel.close();
      window.removeEventListener('pageshow', restored);
    });
  }

  /** Asks who is signed in. Without an answer, nobody is sent to the sign-in page. */
  load() {
    if (this.shared.isOver()) this.closeForgotten();
    else this.identify();
  }

  /**
   * The hour of a shared computer is over, but the server may count it differently: it closes
   * that session before anything is shown. Without its answer, nothing is. Somebody else may have
   * just come in from a provider: their session stays.
   */
  private closeForgotten() {
    const body = { openedAt: this.shared.openedAt() };
    this.api.call('sign_in.sign_out', { body }).subscribe({
      next: ({ provider }) => {
        this.shared.stop();
        if (!provider) return this.identify();
        this.exit.keep(provider);
        this.hide('/deconnexion');
      },
      error: () => this.progress.set('unavailable'),
    });
  }

  private identify() {
    this.api.call('sign_in.show').subscribe({
      next: (account) => {
        this.follow(account);
        this.current.set(account);
        this.progress.set('ready');
      },
      error: ({ code }: ApiFailure) => {
        if (code === 'E_SIGNED_OUT') {
          void this.forgetRollCalls();
          this.progress.set('ready');
        } else if (this.kept.owner()) void this.startOffline();
        else this.progress.set('unavailable');
      },
    });
  }

  /**
   * Opens the roll calls that this device has kept today, with nothing else. The server still
   * checks who sends them.
   */
  private async startOffline() {
    const today = dayOfDevice();
    await this.kept.clean(this.kept.owner(), today);
    const day = await this.kept.dayOf(today);
    if (day) {
      this.offline.set(true);
      this.current.set({
        ...day.account,
        actions: ['attendance.call'],
        asksDevice: false,
      });
    }
    this.progress.set(day ? 'ready' : 'unavailable');
  }

  /** Asks again who is signed in, after a start without the server */
  async reconnect() {
    const former = this.account();
    const session = await firstValueFrom(this.api.call('sign_in.show')).catch(
      () => null,
    );
    if (!session) return;
    if (nameOf(session) !== former?.login) return this.startAgain();
    this.current.set(session);
    this.offline.set(false);
  }

  private forgetRollCalls() {
    return this.kept.clean(null, dayOfDevice());
  }

  signIn(input: Api['sign_in.sign_in']['body']): Observable<void> {
    const answer = this.api.call('sign_in.sign_in', { body: input });
    return this.open(answer, input.isShared === true);
  }

  activate(input: Api['activation.activate']['body']): Observable<void> {
    const answer = this.api.call('activation.activate', { body: input });
    return this.open(answer, input.isShared === true);
  }

  resetPassword(input: Api['password_reset.reset']['body']): Observable<void> {
    const answer = this.api.call('password_reset.reset', { body: input });
    return this.open(answer, input.isShared === true);
  }

  /** The hour of a shared computer has already started, with the password */
  enterCode(code: string): Observable<void> {
    const answer = this.api.call('second_step.enter', { body: { code } });
    return this.keep(answer);
  }

  /** Reads the session again, once a missing step has been done */
  refresh(): Observable<void> {
    return this.keep(this.api.call('sign_in.show'));
  }

  /** Links the account to the person whom a provider knows, and opens it */
  link(input: Api['account_links.link']['body']): Observable<void> {
    return this.keep(this.api.call('account_links.link', { body: input }));
  }

  answerDevice(isPersonal: boolean): Observable<void> {
    return this.api
      .call('sign_in.answer_device', { body: { isPersonal } })
      .pipe(map(() => this.settle(isPersonal)));
  }

  /** The person goes on without an answer: the session stays a short one */
  leaveDeviceUnknown() {
    this.settle(false);
  }

  /**
   * The provider still knows the person, and would let the next one in: a page says so, unless
   * the person asked for another one.
   */
  signOut(next?: string): Observable<void> {
    return this.api.call('sign_in.sign_out').pipe(
      map(({ provider }) => {
        if (provider && !next) this.exit.keep(provider);
        this.leave(next ?? (provider ? '/deconnexion' : '/connexion'));
      }),
    );
  }

  private settle(isPersonal: boolean) {
    const isShared = !isPersonal;
    this.current.update((session) =>
      session?.step === 'done'
        ? { ...session, asksDevice: false, isShared }
        : session,
    );
    this.shared.start(isShared, this.account()?.openedAt);
  }

  /** The server knows better than this page how long the session lasts */
  private follow(session: OpenSession) {
    if (session.step !== 'done') return;
    if (session.isShared) void this.forgetRollCalls();
    this.shared.start(session.isShared, session.openedAt);
  }

  private open(answer: Observable<OpenSession>, isShared: boolean) {
    return this.keep(
      answer.pipe(
        tap(({ openedAt }) => {
          if (isShared) void this.forgetRollCalls();
          this.shared.start(isShared, openedAt);
        }),
      ),
    );
  }

  private keep(answer: Observable<OpenSession>): Observable<void> {
    return answer.pipe(
      tap((session) => {
        this.follow(session);
        this.current.set(session);
        this.tell(nameOf(session));
      }),
      map(() => undefined),
    );
  }

  /**
   * The session is no longer the one shown, or misses a second step: the page empties at once,
   * then loads again
   */
  private startAgain() {
    this.progress.set('leaving');
    this.current.set(null);
    this.page.reload();
  }

  private expire() {
    const step = this.step();
    if (!step) return;
    const search = new URLSearchParams({
      [RETURN_KEY]: returnAddressFrom(this.router.url),
    });
    if (step === 'code') search.set(EXPIRED_KEY, 'oui');
    this.leave(`/connexion?${search}`);
  }

  /** The names go from the device before the browser leaves the page, which could stop it */
  private leave(address: string) {
    const hasNames = this.kept.owner() !== null;
    const forgetting = this.forgetRollCalls();
    this.shared.stop();
    if (!hasNames) return this.hide(address);
    this.empty();
    const patience = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS));
    void Promise.race([forgetting, patience]).then(() =>
      this.page.open(address),
    );
  }

  private hide(address: string) {
    this.empty();
    this.page.open(address);
  }

  /** The pages disappear at once, before the browser has loaded the next one */
  private empty() {
    this.progress.set('leaving');
    this.current.set(null);
    this.tell(null);
  }

  private tell(login: string | null) {
    this.channel.postMessage({ login } satisfies SessionNews);
  }
}
