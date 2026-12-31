import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeSkeletonRows,
  AeToaster,
  isWideScreen,
} from '@gadia/aether-ui';
import {
  AeRollCall,
  AeRollCallGroup,
  AeRollCallRow,
  AeSummaryBar,
  AttendanceStatus,
} from '@gadia/aether-ui/attendance';
import { firstValueFrom, from } from 'rxjs';

import {
  describeOutcome,
  Noted,
  PRESENT,
  Pupil,
  RollCall,
  Sending,
  versionOf,
} from '@core/roll-call-content';
import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure, isDown } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { KeptLesson, KeptRollCalls, readHere } from '@core/kept-roll-calls';
import { RollCallSync } from '@core/roll-call-sync';
import { Session } from '@core/session';
import { UnsavedWork } from '@core/unsaved-work';
import { injectChange } from '@shared/change';
import { PageLayout } from '@shared/page-layout';
import { listedName, nameOf } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import { momentOf, writeMinute } from '../timetable/schedule';
import { CheckSheet } from './check-sheet';
import { EntryDrawer } from '../record/entry-drawer';
import { IncidentDrawer } from '../record/incident-drawer';
import { MeasureDrawer } from '../record/measure-drawer';
import type { Pupil as RecordPupil } from '../record/record-texts';
import { PupilSheet, Told } from './pupil-sheet';
import {
  arrange,
  checkDelays,
  countPupils,
  describeExit,
  describeLesson,
  doubtful,
  Draft,
  entriesOf,
  groupsOf,
  hintOf,
  lateNow,
  neverSeen,
  notesIn,
  noteDown,
  openAt,
  notedOf,
  statusOf,
  summarize,
} from './roll-call-list';
import { RollCallReport } from './roll-call-report';

const NOTHING: Draft = new Map();

/** After this time, the person is told that the list waits on the device */
const PATIENCE_MS = 3_000;

const WAITS_HERE =
  'Votre appel est enregistré sur cet appareil. Il partira au retour du réseau.';
const NEEDS_NETWORK =
  'Le serveur ne répond pas, et cet appareil ne garde aucun appel. Laissez cette page ouverte et réessayez, ou prévenez la vie scolaire.';

const STATE_NAMES: Record<Noted['state'], string> = {
  present: 'présent',
  absent: 'absent',
  late: 'en retard',
  exempted: 'dispensé',
};

/**
 * Who is there in one lesson. Everybody is present at first, on the screen only: nothing is
 * known of anybody before the roll call is sent as a whole.
 */
@Component({
  selector: 'gadia-roll-call',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeEmptyState,
    AeRollCall,
    AeRollCallGroup,
    AeRollCallRow,
    AeSkeletonRows,
    AeSummaryBar,
    CheckSheet,
    EntryDrawer,
    IncidentDrawer,
    MeasureDrawer,
    NgTemplateOutlet,
    PageLayout,
    PupilSheet,
    RollCallReport,
    RouterLink,
  ],
  templateUrl: './roll-call.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RollCallPage {
  private readonly api = inject(ApiClient);
  private readonly session = inject(Session);
  private readonly kept = inject(KeptRollCalls);
  private readonly sync = inject(RollCallSync);
  private readonly toaster = inject(AeToaster);
  private readonly work = inject(UnsavedWork);
  private readonly abilities = inject(Abilities);
  protected readonly change = injectChange();
  protected readonly isWide = isWideScreen();
  protected readonly listedName = listedName;
  protected readonly describeLesson = describeLesson;
  protected readonly describeExit = describeExit;
  protected readonly hintOf = hintOf;
  protected readonly statusOf = statusOf;

  /** The lesson, from the address */
  readonly id = input.required<string>();

  /** Null until the first answer */
  protected readonly shown = signal<RollCall | null>(null);
  protected readonly problem = signal('');
  protected readonly draft = signal<Draft>(NOTHING);
  protected readonly isCorrecting = signal(false);
  protected readonly opened = signal<Pupil | null>(null);
  protected readonly told = signal<{ what: Told; pupil: RecordPupil } | null>(
    null,
  );
  protected readonly toCheck = signal<Pupil[] | null>(null);
  protected readonly openedAt = signal(0);

  protected readonly title = computed(() => {
    const names = groupsOf(this.shown()?.lesson ?? { groups: [] });
    return names ? `Appel, ${names}` : 'Appel';
  });
  protected readonly replaced = computed(() =>
    listed((this.shown()?.lesson.replacedTeachers ?? []).map(nameOf)),
  );
  protected readonly isFinished = computed(
    () => this.shown()?.rollCall?.isFinished ?? false,
  );
  protected readonly parts = computed(() => {
    const content = this.shown();
    return content && arrange(content);
  });

  /** A computer shows everybody by name, in two columns */
  protected readonly everybody = computed(
    () => this.shown()?.pupils.filter(({ isRelative }) => !isRelative) ?? [],
  );
  protected readonly relatives = computed(() =>
    listed((this.parts()?.relatives ?? []).map(nameOf)),
  );
  protected readonly summary = computed(() => {
    const content = this.shown();
    return content ? summarize(countPupils(content, this.draft())) : '';
  });
  protected readonly entries = computed(() => {
    const content = this.shown();
    return content ? entriesOf(content, this.draft()) : [];
  });
  protected readonly status = computed(() => {
    if (!this.isFinished()) return 'Appel pas encore terminé';
    const count = this.entries().length;
    return count
      ? `${counted(count, 'correction')} à enregistrer`
      : 'Rien n’a changé';
  });

  /** The list waits on this device */
  protected readonly isWaiting = signal(false);

  protected readonly isCorrectionWaiting = signal(false);

  /** The server did not answer: the list is the one kept today on this device */
  protected readonly isFromDevice = signal(false);

  /** Day of the device when the list was read: it is never for the next one */
  private readOn = '';

  /** Null until the browser has answered. A shared computer keeps nothing. */
  private readonly canKeep = signal<boolean | null>(null);

  /**
   * The same content keeps its identifier: sending it again, when the answer was lost, writes
   * nothing twice.
   */
  private last: { content: string; id: string } | null = null;

  /** Only the last reading counts */
  private reading = 0;

  constructor() {
    effect(() => {
      this.id();
      untracked(() => this.readAgain());
    });
    effect(() => {
      const isLost = this.draft().size > 0 && this.canKeep() === false;
      this.work.exists.set(isLost);
    });
    effect(() => {
      const [draft, isCorrecting] = [this.draft(), this.isCorrecting()];
      const content = untracked(this.shown);
      if (content) void this.keepDraft(content, draft, isCorrecting);
    });
    this.sync.received
      .pipe(takeUntilDestroyed())
      .subscribe(({ lesson, outcome }) => {
        if (lesson.id !== this.id()) return;
        if (!this.isBusy()) this.load();
        else if (outcome?.kept.length && !this.change.sending())
          void this.giveWay(outcome.kept);
      });
    const comeBack = () => {
      if (document.visibilityState !== 'visible') return;
      if (this.isOfAnotherDay()) this.readAgain();
      else if (!this.isBusy()) this.load();
    };
    document.addEventListener('visibilitychange', comeBack);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', comeBack);
      this.silence();
      this.work.exists.set(false);
    });
  }

  /** A page left open would note the pupils of today in the lesson of yesterday */
  private isOfAnotherDay() {
    return !!this.shown() && this.readOn !== momentOf(new Date()).day;
  }

  /** What is written about a pupil never waits on this device */
  protected readonly canTell = computed(
    () =>
      this.abilities.can('record.write') &&
      !this.isFromDevice() &&
      !this.isWaiting() &&
      !this.session.isOffline(),
  );

  protected openTold({ id, firstName, lastName }: Pupil, what: Told) {
    const className = groupsOf(this.shown()?.lesson ?? { groups: [] });
    this.opened.set(null);
    this.told.set({ what, pupil: { id, firstName, lastName, className } });
  }

  protected finishTelling(text: string) {
    this.told.set(null);
    this.toaster.show(text, { tone: 'success' });
  }

  /** Nothing moves under the finger of somebody who is working */
  private isBusy() {
    return (
      this.draft().size > 0 ||
      this.isCorrecting() ||
      !!this.opened() ||
      !!this.told() ||
      !!this.toCheck() ||
      this.change.sending()
    );
  }

  /**
   * Somebody else had noted these pupils: what is being corrected here was based on a note that
   * the server never wrote. It is forgotten at once, then the real one is read.
   */
  private async giveWay(kept: string[]) {
    const content = this.shown();
    if (!content) return;
    const { id } = content.lesson;
    this.shown.set(neverSeen(content, kept));
    this.draft.update(
      (draft) => new Map([...draft].filter(([one]) => !kept.includes(one))),
    );
    if (kept.includes(this.opened()?.id ?? '')) this.opened.set(null);
    const lesson = await this.kept.lesson(this.login(), id);
    if (lesson?.waiting.length) return;
    const call = this.api.call('roll_calls.show', { params: { id } });
    const fresh = await firstValueFrom(call).catch(() => null);
    if (!fresh) return;
    await this.sync.keep(fresh);
    const before = this.shown();
    if (before?.lesson.id !== id || this.change.sending()) return;
    const draft = notesIn(before, this.draft());
    this.shown.set(fresh);
    this.draft.set(this.takeBack(fresh, { draft }));
    this.isWaiting.set(false);
  }

  protected load() {
    const turn = ++this.reading;
    this.problem.set('');
    const isCurrent = () =>
      turn === this.reading && !(this.shown() && this.isBusy());
    void this.read(this.id(), isCurrent);
  }

  /** What waits here is newer than the answer of the server */
  private async read(id: string, isCurrent: () => boolean) {
    const { day } = momentOf(new Date());
    const lesson = await this.kept.lesson(this.login(), id);
    if (!isCurrent()) return;
    if (lesson?.waiting.length) {
      const content = readHere(lesson);
      this.canKeep.set(true);
      if (content && lesson.day === day) this.show(content, lesson);
      else this.problem.set(WAITS_HERE);
      void this.sync.flush();
      return;
    }
    if (lesson?.refusal)
      this.change.problem.set(
        describeFailure(new ApiFailure('refused', lesson.refusal)),
      );
    try {
      const content = await firstValueFrom(
        this.api.call('roll_calls.show', { params: { id } }),
      );
      this.canKeep.set(await this.sync.keep(content));
      if (isCurrent()) this.show(content, lesson);
    } catch (error) {
      const failure = error as ApiFailure;
      if (!isCurrent()) return;
      if (isDown(failure) && lesson?.content && lesson.day === day) {
        this.canKeep.set(true);
        this.show(lesson.content, lesson, true);
        return;
      }
      if (!isDown(failure)) this.shown.set(null);
      this.problem.set(describeFailure(failure));
    }
  }

  /**
   * Takes back what was being noted here before the application was closed. A colleague may have
   * finished the roll call meanwhile: only a correction goes on then. What the page already shows
   * needs nothing back.
   */
  private show(
    content: RollCall,
    lesson: KeptLesson | null,
    isFromDevice = false,
  ) {
    const isWaiting = !!lesson?.waiting.length;
    const isFinished = content.rollCall?.isFinished ?? false;
    const now = momentOf(new Date());
    if (!this.shown() && lesson && isFinished === lesson.isCorrecting) {
      this.isCorrecting.set(isFinished);
      this.draft.set(this.takeBack(content, lesson));
    }
    this.readOn = now.day;
    this.isWaiting.set(isWaiting);
    this.isCorrectionWaiting.set(!!lesson?.content?.rollCall?.isFinished);
    this.isFromDevice.set(isFromDevice);
    this.shown.set(isWaiting || isFromDevice ? openAt(content, now) : content);
  }

  /** Only what still stands on the note that the person had seen */
  private takeBack(
    content: RollCall,
    { draft }: Pick<KeptLesson, 'draft'>,
  ): Draft {
    const notes = new Map(draft.map((note) => [note.pupilId, note]));
    const mine = content.pupils.filter(({ id }) => notes.has(id));
    const isStanding = (pupil: Pupil) =>
      notes.get(pupil.id)!.seen === versionOf(pupil);
    const changed = mine.filter((pupil) => !isStanding(pupil));
    if (changed.length)
      this.toaster.show(
        `Quelqu’un d’autre a noté ${listed(changed.map(nameOf))} depuis. Sa note est gardée : corrigez-la si besoin.`,
        { tone: 'warning' },
      );
    return new Map(
      mine.filter(isStanding).map(({ id }) => [id, notes.get(id)!.noted]),
    );
  }

  private async keepDraft(
    content: RollCall,
    chosen: Draft,
    isCorrecting: boolean,
  ) {
    const draft = notesIn(content, chosen);
    await this.kept.change(
      this.login(),
      content.lesson.id,
      (lesson) => lesson && { ...lesson, draft, isCorrecting },
    );
  }

  private login() {
    return this.session.account()?.login ?? '';
  }

  protected notedOf(pupil: Pupil) {
    return notedOf(pupil, this.draft());
  }

  protected leftOf(pupil: Pupil) {
    const { exit } = this.notedOf(pupil);
    return exit ? describeExit(exit) : undefined;
  }

  protected isOut(pupil: Pupil) {
    return this.notedOf(pupil).exit?.returnMinute === null;
  }

  protected arrivalOf(pupil: Pupil) {
    const { lateMinutes } = this.notedOf(pupil);
    return lateMinutes === null
      ? undefined
      : writeMinute(this.shown()!.lesson.startMinute + lateMinutes);
  }

  protected choose(pupil: Pupil, status: AttendanceStatus) {
    const { minute } = momentOf(new Date());
    if (status === 'late')
      this.note(pupil, lateNow(this.shown()!.lesson, minute));
    else if (status === 'absent' || status === 'present')
      this.note(pupil, { ...PRESENT, state: status });
  }

  /** The minutes are typed: nothing is said for each of them */
  protected setDelay(pupil: Pupil, lateMinutes: number | null) {
    const noted = { ...this.notedOf(pupil), lateMinutes };
    this.draft.update((draft) => noteDown(draft, pupil, noted));
  }

  protected open(pupil: Pupil) {
    this.openedAt.set(momentOf(new Date()).minute);
    this.opened.set(pupil);
  }

  protected decide(pupil: Pupil, noted: Noted) {
    this.opened.set(null);
    this.note(pupil, noted);
  }

  protected comeBackIn(pupil: Pupil) {
    const noted = this.notedOf(pupil);
    const { endMinute } = this.shown()!.lesson;
    const minute = Math.max(
      noted.exit!.minute,
      Math.min(momentOf(new Date()).minute, endMinute),
    );
    this.note(pupil, {
      ...noted,
      exit: { ...noted.exit!, returnMinute: minute },
    });
  }

  /** Closes a correction: what was changed and not saved is lost, as the button says */
  protected giveUp() {
    this.silence();
    this.change.problem.set('');
    this.draft.set(NOTHING);
    this.isCorrecting.set(false);
  }

  protected askToFinish() {
    if (this.isOfAnotherDay()) return this.readAgain();
    const content = this.shown()!;
    const wrong = checkDelays(content, this.draft());
    this.change.problem.set(wrong);
    if (wrong) return;
    const pupils = doubtful(content, this.draft());
    if (pupils.length) this.toCheck.set(pupils);
    else this.finish();
  }

  protected finish() {
    if (this.isOfAnotherDay()) return this.readAgain();
    const pupils = this.entries();
    this.toCheck.set(null);
    this.silence();
    const wrong = checkDelays(this.shown()!, this.draft());
    this.change.problem.set(wrong);
    if (wrong) return;
    const body: Sending = {
      id: this.sendingIdOf(pupils),
      deviceTime: new Date().toISOString(),
      pupils,
    };
    const content = this.shown()!;
    this.change.send(
      from(this.deliver(content, body)),
      () => this.readAgain(),
      (failure) =>
        failure.kind === 'unreachable'
          ? NEEDS_NETWORK
          : describeFailure(failure),
    );
  }

  /**
   * Written here first. With a network, the answer comes before the person sees that it waits. A
   * device that keeps nothing sends it at once.
   */
  private async deliver(content: RollCall, body: Sending) {
    if (await this.sync.add(content, body)) {
      const patience = new Promise((resolve) =>
        setTimeout(resolve, PATIENCE_MS),
      );
      await Promise.race([this.sync.flush(), patience]);
      return;
    }
    this.canKeep.set(false);
    const outcome = await firstValueFrom(
      this.api.call('roll_calls.finish', {
        params: { id: content.lesson.id },
        body: { ...body, login: this.login() },
      }),
    );
    const text = describeOutcome(outcome, content.pupils);
    if (text) this.toaster.show(text, { tone: 'warning' });
  }

  protected sendNow() {
    this.change.send(from(this.sync.retry()), () => this.load());
  }

  private readAgain() {
    this.opened.set(null);
    this.toCheck.set(null);
    this.shown.set(null);
    this.draft.set(NOTHING);
    this.isCorrecting.set(false);
    this.load();
  }

  private note(pupil: Pupil, noted: Noted) {
    if (this.isOfAnotherDay()) return this.readAgain();
    const before = this.draft();
    this.draft.set(noteDown(before, pupil, noted));
    if (!this.toCheck()) this.tell(pupil, noted, before);
  }

  /** Only the last gesture is offered back: a pile of messages would cover the list */
  private tell(pupil: Pupil, noted: Noted, before: Draft) {
    this.silence();
    const isOut = noted.exit?.returnMinute === null;
    const state = isOut ? 'sorti' : STATE_NAMES[noted.state];
    this.toaster.show(`${nameOf(pupil)} : ${state}.`, {
      action: { label: 'Annuler', run: () => this.draft.set(before) },
    });
  }

  /** A gesture that has been sent can no longer be undone from its message */
  private silence() {
    for (const { id } of this.toaster.toasts()) this.toaster.dismiss(id);
  }

  private sendingIdOf(pupils: Sending['pupils']) {
    const content = JSON.stringify([this.id(), pupils]);
    if (this.last?.content !== content)
      this.last = { content, id: crypto.randomUUID() };
    return this.last.id;
  }
}
