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
import { Subscription } from 'rxjs';

import { Api } from '@core/api.types';
import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { UnsavedWork } from '@core/unsaved-work';
import { injectChange } from '@shared/change';
import { PageLayout } from '@shared/page-layout';
import { listedName, nameOf } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import { momentOf, writeMinute } from '../timetable/schedule';
import { CheckSheet } from './check-sheet';
import { PupilSheet } from './pupil-sheet';
import {
  arrange,
  checkDelays,
  countPupils,
  describeExit,
  describeLesson,
  describeOutcome,
  doubtful,
  Draft,
  entriesOf,
  groupsOf,
  hintOf,
  lateNow,
  noteDown,
  Noted,
  notedOf,
  PRESENT,
  Pupil,
  RollCall,
  statusOf,
  summarize,
} from './roll-call-list';
import { RollCallReport } from './roll-call-report';

type Body = Api['roll_calls.finish']['body'];

const NOTHING: Draft = new Map();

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
  private readonly toaster = inject(AeToaster);
  private readonly work = inject(UnsavedWork);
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

  /**
   * The same content keeps its identifier: sending it again, when the answer was lost, writes
   * nothing twice.
   */
  private last: { content: string; id: string } | null = null;
  private pending = Subscription.EMPTY;

  constructor() {
    effect((onCleanup) => {
      this.id();
      untracked(() => {
        this.shown.set(null);
        this.load();
      });
      onCleanup(() => this.pending.unsubscribe());
    });
    effect(() => this.work.exists.set(this.draft().size > 0));
    const comeBack = () => {
      const isBusy =
        this.draft().size > 0 ||
        this.opened() ||
        this.toCheck() ||
        this.change.sending();
      if (document.visibilityState === 'visible' && !isBusy) this.load();
    };
    document.addEventListener('visibilitychange', comeBack);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', comeBack);
      this.silence();
      this.work.exists.set(false);
    });
  }

  protected load() {
    this.pending.unsubscribe();
    this.problem.set('');
    this.pending = this.api
      .call('roll_calls.show', { params: { id: this.id() } })
      .subscribe({
        next: (content) => {
          this.draft.set(NOTHING);
          this.shown.set(content);
        },
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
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
    const content = this.shown()!;
    const wrong = checkDelays(content, this.draft());
    this.change.problem.set(wrong);
    if (wrong) return;
    const pupils = doubtful(content, this.draft());
    if (pupils.length) this.toCheck.set(pupils);
    else this.finish();
  }

  protected finish() {
    const pupils = this.entries();
    this.toCheck.set(null);
    this.silence();
    const wrong = checkDelays(this.shown()!, this.draft());
    this.change.problem.set(wrong);
    if (wrong) return;
    const body: Body = {
      id: this.sendingIdOf(pupils),
      deviceTime: new Date().toISOString(),
      pupils,
    };
    this.change.send(
      this.api.call('roll_calls.finish', { params: { id: this.id() }, body }),
      (outcome) => {
        const text = describeOutcome(outcome, this.shown()?.pupils ?? []);
        if (text) this.toaster.show(text, { tone: 'warning' });
        this.draft.set(NOTHING);
        this.isCorrecting.set(false);
        this.shown.set(null);
        this.load();
      },
    );
  }

  private note(pupil: Pupil, noted: Noted) {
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

  private sendingIdOf(pupils: Body['pupils']) {
    const content = JSON.stringify([this.id(), pupils]);
    if (this.last?.content !== content)
      this.last = { content, id: crypto.randomUUID() };
    return this.last.id;
  }
}
