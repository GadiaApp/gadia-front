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
import { Router, RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeFooter,
  AeIconButton,
  AeMenu,
  AeMenuItem,
  AeModal,
  AePanelTrigger,
  AeSkeletonRows,
  AeToaster,
  isWideScreen,
} from '@gadia/aether-ui';
import { AeLessonToFix } from '@gadia/aether-ui/timetable';
import { Subscription } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { PageLayout } from '@shared/page-layout';
import { nameOf } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import {
  addDays,
  fullDay,
  momentOf,
  readDay,
  subjectOf,
  weekdayOf,
  writeMinute,
  writeMoment,
} from '../timetable/schedule';
import { AbsenceDrawer } from './absence-drawer';
import { ClosureDrawer } from './closure-drawer';
import { ConfirmDrawer } from './confirm-drawer';
import {
  bylineOf,
  BACK_TO_NORMAL,
  Closure,
  Day,
  DayLesson,
  dayToSettle,
  decisionOf,
  describeOffer,
  describeSpan,
  findSettled,
  groupsOf,
  Outing,
  peopleOf,
  roomsOf,
  TeacherAbsence,
  titleOf,
  urgencyOf,
} from './day-texts';
import { ExtraDrawer } from './extra-drawer';
import { MoveDrawer } from './move-drawer';
import { OutingDrawer } from './outing-drawer';
import { ReplaceDrawer } from './replace-drawer';
import { RoomDrawer } from './room-drawer';

const CLOCK_MS = 30_000;
const SUNDAY = 7;

type LessonPanel = 'replace' | 'room' | 'other' | 'cancel' | 'restore';

type DayOffers = Response<'substitution_offers.day'>;

interface Panel {
  kind:
    | LessonPanel
    | 'absence'
    | 'back'
    | 'closure'
    | 'extra'
    | 'outing'
    | 'unout';
  lessonId?: string;
  absence?: TeacherAbsence;
  outing?: Outing;
}

/**
 * What has to be settled on a day: lessons without their teacher, absences and outings. It is read
 * again when somebody comes back to the page, and not by itself: every reading is logged, and
 * would keep the session of an unattended computer open.
 */
@Component({
  selector: 'gadia-today',
  imports: [
    AbsenceDrawer,
    AeActions,
    AeBanner,
    AeButton,
    AeEmptyState,
    AeFooter,
    AeIconButton,
    AeLessonToFix,
    AeMenu,
    AeMenuItem,
    AeModal,
    AePanelTrigger,
    AeSkeletonRows,
    ClosureDrawer,
    ConfirmDrawer,
    ExtraDrawer,
    MoveDrawer,
    OutingDrawer,
    PageLayout,
    ReplaceDrawer,
    RoomDrawer,
    RouterLink,
  ],
  templateUrl: './today.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Today {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly toaster = inject(AeToaster);
  protected readonly change = injectChange();
  protected readonly isWide = isWideScreen();
  protected readonly nameOf = nameOf;
  protected readonly nameAll = (people: Parameters<typeof nameOf>[0][]) =>
    listed(people.map(nameOf));
  protected readonly groupsOf = groupsOf;
  protected readonly peopleOf = peopleOf;
  protected readonly backToNormal = BACK_TO_NORMAL;
  protected readonly bylineOf = bylineOf;
  protected readonly decisionOf = decisionOf;
  protected readonly describeSpan = describeSpan;
  protected readonly urgencyOf = urgencyOf;
  protected readonly writeMinute = writeMinute;
  protected readonly subjectOf = subjectOf;

  readonly jour = input<string>();

  protected readonly now = signal(momentOf(new Date()));
  protected readonly usualDay = computed(() => dayToSettle(this.now()));
  protected readonly day = computed(
    () => readDay(this.jour()) ?? this.usualDay(),
  );

  /** Null until the first answer about this day */
  protected readonly shown = signal<Day | null>(null);
  protected readonly problem = signal('');

  /** Lessons that several teachers can take. Without an answer, the page does without them. */
  protected readonly offered = signal<DayOffers | null>(null);

  /** What a colleague did in the meantime */
  protected readonly news = signal('');
  protected readonly panel = signal<Panel | null>(null);

  protected readonly title = computed(() =>
    this.day() === this.now().day
      ? `Aujourd’hui, ${fullDay(this.day()).toLowerCase()}`
      : fullDay(this.day()),
  );
  protected readonly clock = computed(() => {
    const { day, minute } = this.now();
    return this.day() === day
      ? `Il est ${writeMinute(minute)}.`
      : `Nous sommes ${fullDay(day).toLowerCase()}, il est ${writeMinute(minute)}.`;
  });
  protected readonly shownAt = computed(() => this.shown()?.shownAt ?? null);

  /** "lundi à 7 h", in the evening and at the weekend */
  protected readonly seenAt = computed(() => {
    const shownAt = this.shownAt();
    return shownAt ? writeMoment(shownAt, this.now()) : undefined;
  });
  protected readonly canRepair = computed(() => {
    const day = this.shown();
    return !!day?.canRepair && day.pending.some(({ hasBegun }) => !hasBegun);
  });
  protected readonly pendingTitle = computed(
    () =>
      `${counted(this.shown()?.pending.length ?? 0, 'cours', 'cours')} sans décision`,
  );

  /** Read again with the day, so that its version is always the last one */
  protected readonly chosen = computed(() => {
    const [id, day] = [this.panel()?.lessonId, this.shown()];
    return (
      day && [...day.pending, ...day.settled].find((lesson) => lesson.id === id)
    );
  });

  private pending = Subscription.EMPTY;
  private reading = Subscription.EMPTY;

  constructor() {
    effect((onCleanup) => {
      this.day();
      untracked(() => {
        this.shown.set(null);
        this.offered.set(null);
        this.panel.set(null);
        this.news.set('');
        this.load();
      });
      onCleanup(() => {
        this.pending.unsubscribe();
        this.reading.unsubscribe();
      });
    });
    const timer = setInterval(
      () => this.now.set(momentOf(new Date())),
      CLOCK_MS,
    );
    const comeBack = () => {
      if (document.visibilityState === 'hidden') return;
      this.now.set(momentOf(new Date()));
      this.load();
    };
    document.addEventListener('visibilitychange', comeBack);
    window.addEventListener('online', comeBack);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', comeBack);
      window.removeEventListener('online', comeBack);
    });
  }

  /** After a change made here, there is nothing to tell */
  protected load(isTold = true) {
    const before = this.shown()?.pending ?? [];
    this.pending.unsubscribe();
    this.problem.set('');
    this.pending = this.api
      .call('days.show', { params: { day: this.day() } })
      .subscribe({
        next: (day) => {
          this.shown.set(day);
          if (isTold) this.tell(findSettled(before, day.settled));
        },
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
    this.reading.unsubscribe();
    this.reading = this.api
      .call('substitution_offers.day', { params: { day: this.day() } })
      .subscribe({
        next: (offered) => this.offered.set(offered),
        error: () => {},
      });
  }

  protected offerOf({ id }: DayLesson) {
    return this.offered()?.offers.find(({ lessonId }) => lessonId === id);
  }

  protected goTo(day: string | null) {
    void this.router.navigate([], {
      queryParams: { jour: day === this.usualDay() ? null : day },
      queryParamsHandling: 'merge',
    });
  }

  protected move(count: -1 | 1) {
    const next = addDays(this.day(), count);
    this.goTo(weekdayOf(next) === SUNDAY ? addDays(next, count) : next);
  }

  protected open(kind: LessonPanel, { id }: DayLesson) {
    this.change.problem.set('');
    this.panel.set({ kind, lessonId: id });
  }

  protected finish(text: string) {
    this.panel.set(null);
    this.toaster.show(text, { tone: 'success' });
    this.load(false);
  }

  protected cancel(lesson: DayLesson, isUrgent: boolean) {
    this.send('day_changes.cancel', lesson, isUrgent, 'annulé');
  }

  protected restore(lesson: DayLesson, isUrgent: boolean) {
    this.send('day_changes.restore', lesson, isUrgent, 'cours normal');
  }

  protected removeAbsence({ id, teacher }: TeacherAbsence) {
    const params = { id };
    this.change.send(this.api.call('absences.remove_teacher', { params }), () =>
      this.finish(`Absence de ${nameOf(teacher)} retirée.`),
    );
  }

  /** Lessons whose teacher or room was taken since stay cancelled, and have to be seen */
  protected removeOuting({ id, group }: Outing, isUrgent: boolean) {
    const sent = { params: { id }, body: { isUrgent } };
    this.change.send(
      this.api.call('absences.remove_group', sent),
      ({ keptCancelled }) => {
        this.finish(`Sortie retirée : ${group.name}.`);
        const count = keptCancelled.length;
        if (count)
          this.news.set(
            `${counted(count, 'cours reste annulé', 'cours restent annulés')} : le professeur, la salle ou les élèves sont pris à cette heure.`,
          );
      },
    );
  }

  /** "Anglais, 2de B, 10 h" */
  protected nameLesson = (lesson: DayLesson) =>
    `${titleOf(lesson)}, ${writeMinute(lesson.startMinute)}`;

  protected describePlace = (lesson: DayLesson) =>
    [groupsOf(lesson), roomsOf(lesson), counted(lesson.pupilCount, 'élève')]
      .filter(Boolean)
      .join(', ');

  /** The room is closed, or nobody knows it yet: the teacher can still be there */
  protected needsRoom = ({ closedRoomIds, isRoomPending }: DayLesson) =>
    closedRoomIds.length > 0 || isRoomPending;

  /** An extra lesson has no usual state, until it is moved or cancelled */
  protected isRestorable = ({ isExtra, isCancelled, planned }: DayLesson) =>
    !isExtra || isCancelled || planned !== null;

  /** Everything that stops a lesson, or is still missing */
  protected describeObstacle(lesson: DayLesson) {
    const { teachers, absentTeacherIds, rooms, closedRoomIds } = lesson;
    const away = teachers.filter(({ id }) => absentTeacherIds.includes(id));
    const closed = rooms.filter(({ id }) => closedRoomIds.includes(id));
    return [
      away.length
        ? `${listed(away.map(nameOf))} ${away.length > 1 ? 'ne sont pas là' : 'n’est pas là'}`
        : '',
      closed.length
        ? `${listed(closed.map(({ name }) => name))} n’est pas disponible`
        : closedRoomIds.length
          ? 'La salle réservée n’est pas disponible'
          : '',
      lesson.isRoomPending ? 'Salle à confirmer' : '',
      describeOffer(this.offerOf(lesson)),
    ]
      .filter(Boolean)
      .join('. ');
  }

  protected reopen({ id, room }: Closure) {
    this.change.send(this.api.call('bookings.remove', { params: { id } }), () =>
      this.finish(`Salle ${room.name} rouverte.`),
    );
  }

  /** A lesson that went to another day is looked for where it was */
  protected settledTime({ date, startMinute, planned }: DayLesson) {
    const isElsewhere = planned && date !== this.day();
    return writeMinute(isElsewhere ? planned.startMinute : startMinute);
  }

  private send(
    name: 'day_changes.cancel' | 'day_changes.restore',
    lesson: DayLesson,
    isUrgent: boolean,
    result: string,
  ) {
    const { id, version } = lesson;
    const sent = { params: { id }, body: { version, isUrgent } };
    this.change.send(
      this.api.call(name, sent),
      () => this.finish(`${this.nameLesson(lesson)} : ${result}.`),
      (failure) => {
        this.load();
        return describeFailure(failure);
      },
    );
  }

  private tell(lesson: DayLesson | undefined) {
    if (!lesson?.changedBy) return;
    this.news.set(
      `${nameOf(lesson.changedBy)} a réglé un cours entre-temps : ${this.nameLesson(lesson)}. La page est à jour.`,
    );
  }
}
