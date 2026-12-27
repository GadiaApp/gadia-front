import {
  DestroyRef,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import { AeToaster } from '@gadia/aether-ui';
import { firstValueFrom, Subject } from 'rxjs';

import { Abilities } from './abilities';
import { ApiClient, ApiFailure } from './api-client';
import { describeFailure } from './error-messages';
import { addSending, KeptLesson, KeptRollCalls } from './kept-roll-calls';
import {
  describeOutcome,
  Outcome,
  receiveHere,
  RollCall,
  Sending,
} from './roll-call-content';
import { Session } from './session';

/** What became of a list, once the server has answered */
export interface Received {
  lesson: KeptLesson;
  outcome: Outcome | null;
  refusal: string | null;
}

/** The server will never accept these lists. Any other failure can end by itself. */
const FINAL = new Set([
  'E_ATTENDANCE_INVALID',
  'E_LESSON_CANCELLED',
  'E_LESSON_NOT_FOUND',
  'E_RIGHT_MISSING',
  'E_ROLL_CALL_FINISHED',
  'E_ROLL_CALL_PARTIAL',
  'E_SENDING_KNOWN',
  'VALIDATION_ERROR',
]);

const RETRY_MS = 30_000;
const PREPARED_FOR_MS = 3_600_000;

const today = () => new Date().toLocaleDateString('sv');

/**
 * Sends the lists that wait on this device, and prepares those of the day. It tries when the
 * application opens, when the network comes back, and from time to time.
 */
@Injectable({ providedIn: 'root' })
export class RollCallSync {
  private readonly api = inject(ApiClient);
  private readonly session = inject(Session);
  private readonly abilities = inject(Abilities);
  private readonly kept = inject(KeptRollCalls);
  private readonly toaster = inject(AeToaster);
  private running: Promise<void> | null = null;
  private isAskedAgain = false;

  /** Lists of the person that the server has not received */
  readonly waiting = signal(0);

  private readonly answers = new Subject<Received>();
  readonly received = this.answers.asObservable();

  constructor() {
    effect(() => {
      const account = this.session.account();
      const isOffline = this.session.isOffline();
      if (account && !isOffline) untracked(() => void this.start());
    });
    const comeBack = () => void this.retry();
    const look = () => {
      if (document.visibilityState === 'visible') void this.retry();
    };
    const timer = setInterval(() => {
      if (this.waiting() > 0 || this.session.isOffline()) look();
    }, RETRY_MS);
    window.addEventListener('online', comeBack);
    document.addEventListener('visibilitychange', look);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      window.removeEventListener('online', comeBack);
      document.removeEventListener('visibilitychange', look);
    });
  }

  /** Without a network at the start, the server has to say first who is signed in */
  async retry() {
    if (this.session.isOffline()) await this.session.reconnect();
    else await this.flush();
  }

  /** Ends once every list has been tried */
  flush(): Promise<void> {
    if (this.running) {
      this.isAskedAgain = true;
      return this.running;
    }
    this.running = this.sendAll().finally(() => (this.running = null));
    return this.running;
  }

  private async start() {
    const login = this.session.account()!.login;
    await this.kept.clean(login, today());
    await this.flush();
    await this.prepare();
  }

  private async sendAll() {
    do {
      this.isAskedAgain = false;
      await this.sendOnce();
    } while (this.isAskedAgain);
    await this.count();
  }

  private async sendOnce() {
    const account = this.session.account();
    if (!account) return;
    await this.count();
    if (!navigator.onLine || this.session.isOffline()) return;
    for (const { id } of await this.kept.lessonsOf(account.login))
      if (!(await this.sendLesson(account.login, id))) return;
  }

  /** Tells whether the server answers: without it, the other lists would wait for nothing */
  private async sendLesson(login: string, id: string) {
    for (;;) {
      let lesson: KeptLesson | null = null;
      await this.kept.change(login, id, (one) => (lesson = markTried(one)));
      const taken = lesson as KeptLesson | null;
      const next = taken?.waiting[0];
      if (!taken || !next) return true;
      try {
        const outcome = await firstValueFrom(
          this.api.call('roll_calls.finish', {
            params: { id },
            body: next.body,
          }),
        );
        await this.kept.change(login, id, (one) => remove(one, next.body.id));
        this.tell({ lesson: taken, outcome, refusal: null });
      } catch (error) {
        const { code } = error as ApiFailure;
        if (!FINAL.has(code)) return false;
        await this.kept.change(login, id, (one) => refuse(one, code));
        this.tell({ lesson: taken, outcome: null, refusal: code });
      }
    }
  }

  /** The person can be on any page when the answer comes */
  private tell(received: Received) {
    const { lesson, outcome, refusal } = received;
    const text = outcome
      ? describeOutcome(outcome, lesson.content?.pupils ?? [])
      : `Appel de ${lesson.title} refusé. ${describeFailure(new ApiFailure('refused', refusal!))}`;
    if (text) this.toaster.show(text, { tone: outcome ? 'warning' : 'danger' });
    this.answers.next(received);
  }

  /** Writes the list here before anything is sent */
  async add(content: RollCall, body: Sending) {
    const { login, firstName, lastName } = this.session.account()!;
    const { id, date } = content.lesson;
    await this.kept.change(login, id, (former) => ({
      login,
      id,
      day: date,
      title: titleOf(content),
      author: { id: login, firstName, lastName },
      content: former?.content ?? content,
      waiting: addSending(former?.waiting ?? [], body),
      draft: [],
      isCorrecting: false,
      refusal: null,
    }));
    await this.count();
  }

  private async count() {
    const login = this.session.account()?.login;
    const lessons = login ? await this.kept.lessonsOf(login) : [];
    this.waiting.set(lessons.filter(({ waiting }) => waiting.length).length);
  }

  /** Reads the lessons of the day before they are needed, then again from time to time */
  private async prepare() {
    const account = this.session.account();
    if (!account || !this.abilities.can('attendance.call')) return;
    if (!this.abilities.hasLessons() || !(await this.kept.canKeep())) return;
    const former = await this.kept.dayOf(today());
    if (former && Date.now() - former.readAt < PREPARED_FOR_MS) return;
    try {
      const day = await firstValueFrom(this.api.call('roll_calls.today'));
      const { login } = account;
      await this.kept.keepDay({
        login,
        account,
        today: day,
        readAt: Date.now(),
      });
      for (const { id, isCancelled } of day.lessons) {
        if (isCancelled) continue;
        const content = await firstValueFrom(
          this.api.call('roll_calls.show', { params: { id } }),
        );
        await this.keep(content);
      }
    } catch {
      return;
    }
  }

  /** What the person has done here and not sent is never replaced by an answer of the server */
  async keep(content: RollCall) {
    const { login, firstName, lastName } = this.session.account()!;
    const { id, date } = content.lesson;
    if (date !== today()) return;
    await this.kept.change(login, id, (former) =>
      former?.waiting.length
        ? former
        : {
            login,
            id,
            content,
            day: date,
            title: titleOf(content),
            author: { id: login, firstName, lastName },
            draft: former?.draft ?? [],
            isCorrecting: former?.isCorrecting ?? false,
            waiting: [],
            refusal: null,
          },
    );
  }
}

const titleOf = ({ lesson: { groups, subject } }: RollCall) =>
  [...groups.map(({ name }) => name), subject.name].join(', ');

/** From now on, the first list is no longer changed: the server may have it */
const markTried = (lesson: KeptLesson | null) =>
  lesson && {
    ...lesson,
    waiting: lesson.waiting.map((one, index) =>
      index === 0 ? { ...one, isTried: true } : one,
    ),
  };

const remove = (lesson: KeptLesson | null, sent: string) =>
  lesson && {
    ...lesson,
    content: lesson.waiting
      .filter(({ body }) => body.id === sent)
      .reduce(
        (before, { body }) =>
          before && receiveHere(before, body, lesson.author),
        lesson.content,
      ),
    waiting: lesson.waiting.filter(({ body }) => body.id !== sent),
  };

/** The lists that follow a refused one only correct it: they have no use without it */
const refuse = (lesson: KeptLesson | null, refusal: string) =>
  lesson && { ...lesson, waiting: [], content: null, draft: [], refusal };
