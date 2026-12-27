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
import {
  addSending,
  KeptLesson,
  KeptRollCalls,
  notesOf,
} from './kept-roll-calls';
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
  'E_ROLL_CALL_OTHER_DAY',
  'E_ROLL_CALL_PARTIAL',
  'E_SENDING_KNOWN',
  'VALIDATION_ERROR',
]);

/** Nothing else can be sent now. Any other failure only holds its own list. */
const stopsAll = ({ kind, code, retryAfter }: ApiFailure) =>
  kind === 'unreachable' ||
  retryAfter !== null ||
  ['E_SIGNED_OUT', 'E_MFA_REQUIRED', 'E_OTHER_PERSON'].includes(code);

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

  /** Sendings that have their answer, for a device that can no longer forget them */
  private readonly answered = new Set<string>();

  /** Last day when the older lists were removed */
  private cleanedOn = '';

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
      if (document.visibilityState === 'visible') void this.comeBack();
    };
    const timer = setInterval(() => {
      const isNewDay = this.cleanedOn !== today();
      if (this.waiting() > 0 || this.session.isOffline() || isNewDay) look();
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
    await this.clean();
    await this.flush();
    await this.prepare();
  }

  /** An application can stay open for days */
  private async comeBack() {
    if (this.session.account() && this.cleanedOn !== today())
      await this.clean();
    await this.retry();
    if (this.session.account() && !this.session.isOffline())
      await this.prepare();
  }

  private async clean() {
    const day = today();
    await this.kept.clean(this.session.account()!.login, day);
    this.cleanedOn = day;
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

  /** Tells whether the other lists can be sent */
  private async sendLesson(login: string, id: string) {
    while (this.session.account()?.login === login) {
      let lesson: KeptLesson | null = null;
      await this.kept.change(login, id, (one) => (lesson = markTried(one)));
      const taken = lesson as KeptLesson | null;
      const next = taken?.waiting[0];
      if (!taken || !next || this.answered.has(next.body.id)) return true;
      try {
        const outcome = await firstValueFrom(
          this.api.call('roll_calls.finish', {
            params: { id },
            body: { ...next.body, login },
          }),
        );
        this.answered.add(next.body.id);
        await this.kept.change(login, id, (one) =>
          remove(one, next.body.id, outcome),
        );
        this.tell({ lesson: taken, outcome, refusal: null });
      } catch (error) {
        const failure = error as ApiFailure;
        const { code } = failure;
        if (code === 'E_OTHER_PERSON') void this.session.reconnect();
        if (!FINAL.has(code)) return !stopsAll(failure);
        this.answered.add(next.body.id);
        const refusal = reasonOf(code, taken);
        await this.kept.change(login, id, (one) => refuse(one, refusal));
        this.tell({ lesson: taken, outcome: null, refusal });
      }
    }
    return false;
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

  /** Writes the list here before anything is sent. Tells whether it could be written. */
  async add(content: RollCall, body: Sending) {
    const { login, firstName, lastName } = this.session.account()!;
    const { id, date } = content.lesson;
    const isWritten = await this.kept.change(login, id, (former) => ({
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
    return isWritten;
  }

  private async count() {
    const login = this.session.account()?.login;
    const lessons = login ? await this.kept.lessonsOf(login) : [];
    const isWaiting = ({ waiting: [first] }: KeptLesson) =>
      !!first && !this.answered.has(first.body.id);
    this.waiting.set(lessons.filter(isWaiting).length);
  }

  /** Reads the lessons of the day before they are needed, at most once an hour */
  private async prepare() {
    const account = this.session.account();
    if (!account || !this.abilities.can('attendance.call')) return;
    if (!this.abilities.hasLessons() || !(await this.kept.canKeep())) return;
    const former = await this.kept.dayOf(today());
    if (former && Date.now() - former.readAt < PREPARED_FOR_MS) return;
    try {
      const day = await firstValueFrom(this.api.call('roll_calls.today'));
      const { login } = account;
      const kept = { login, account, today: day };
      await this.kept.keepDay({ ...kept, readAt: 0 });
      for (const { id, isCancelled } of day.lessons) {
        if (isCancelled) continue;
        const content = await firstValueFrom(
          this.api.call('roll_calls.show', { params: { id } }),
        );
        await this.keep(content);
      }
      await this.kept.keepDay({ ...kept, readAt: Date.now() });
    } catch {
      return;
    }
  }

  /**
   * What the person has done here and not sent is never replaced by an answer of the server.
   * Tells whether the lesson is on this device.
   */
  async keep(content: RollCall) {
    const { login, firstName, lastName } = this.session.account()!;
    const { id, date } = content.lesson;
    if (date !== today()) return false;
    return this.kept.change(login, id, (former) =>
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
            refusal: former?.refusal ?? null,
          },
    );
  }
}

/** After seven days, the server no longer finds the lesson for its teacher */
const reasonOf = (code: string, { day }: KeptLesson) =>
  code === 'E_LESSON_NOT_FOUND' && day < today()
    ? 'E_ROLL_CALL_TOO_LATE'
    : code;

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

/**
 * What somebody else has noted stays in the lists that follow too: a pupil who was left as they
 * were counts as never seen, and the server keeps the note again.
 */
const remove = (
  lesson: KeptLesson | null,
  sent: string,
  { kept, ignored }: Outcome,
) =>
  lesson && {
    ...lesson,
    content: lesson.waiting
      .filter(({ body }) => body.id === sent)
      .reduce(
        (before, { body }) =>
          before &&
          receiveHere(before, body, lesson.author, [...kept, ...ignored]),
        lesson.content,
      ),
    draft: lesson.draft.filter(({ pupilId }) => !kept.includes(pupilId)),
    waiting: lesson.waiting
      .filter(({ body }) => body.id !== sent)
      .map((one) => ({ ...one, body: forgetSeen(one.body, kept) })),
  };

const forgetSeen = (body: Sending, kept: string[]): Sending => ({
  ...body,
  pupils: body.pupils.map((entry) =>
    kept.includes(entry.pupilId) ? { ...entry, seen: 0 } : entry,
  ),
});

/**
 * The lists that follow a refused one only correct it: they have no use without it. On the day
 * itself, their author finds their notes back.
 */
const refuse = (lesson: KeptLesson | null, refusal: string) =>
  lesson && {
    ...lesson,
    waiting: [],
    draft: notesOf(lesson),
    isCorrecting: lesson.content?.rollCall?.isFinished ?? false,
    refusal,
  };
