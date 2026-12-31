import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeIconButton,
  AeMenu,
  AeMenuItem,
  AePanelTrigger,
  AeSkeletonRows,
  isWideScreen,
} from '@gadia/aether-ui';
import {
  AeChangeList,
  AeDayNav,
  AeDayPicker,
  AeLessonPause,
  AeLessonRow,
  AePrintSheet,
  AeScheduleWeek,
  AeSwipe,
  LessonChange,
  ScheduleLesson,
} from '@gadia/aether-ui/timetable';
import { finalize, forkJoin, of, Subscription } from 'rxjs';

import { ApiFailure } from '@core/api-client';
import { BrowserPage } from '@core/browser-page';
import { describeFailure } from '@core/error-messages';
import { School } from '@core/school';
import { formatDay } from '@shared/dates';
import { counted, formatHours } from '@shared/texts';

import {
  Booked,
  Moment,
  addDays,
  closureOn,
  dayName,
  daysOf,
  describeHours,
  describeWeek,
  fullDay,
  headingOf,
  Lesson,
  lessonAfter,
  listChanges,
  listDay,
  momentOf,
  mondayOf,
  Schedule,
  showWeek,
  weekLetter,
  writeMinute,
} from './schedule';
import { showTypicalWeek, TypicalWeek } from './typical-week';
import { previewOfDetention, showDetention } from './detentions';
import { CalendarDrawer } from './calendar-drawer';
import { LessonFrame } from './lesson-frame';
import { describeDuty, previewOf } from './lesson-texts';
import {
  listBookedTimes,
  previewOfBooking,
  showBooking,
} from './room-bookings';
import { Owner, ScheduleReader } from './schedule-reader';

const CLOCK_MS = 30_000;

/** A change must not wait for the person to load the page again */
const FRESH_MS = 5 * 60_000;

/** Room for the lessons on an A4 sheet on its side, in pixels, and the tallest hour */
const SHEET = { height: 610, hour: 86 };

/**
 * The lessons of somebody, of a class or of a room: a week on a computer, a day on a phone. When
 * the connection is lost, what was read stays and says from when it is. Nothing is kept on the
 * device: it can belong to several people.
 */
@Component({
  selector: 'gadia-timetable-view',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeChangeList,
    AeDayNav,
    AeDayPicker,
    AeEmptyState,
    AeIconButton,
    AeMenu,
    AeMenuItem,
    AePanelTrigger,
    AeLessonPause,
    AeLessonRow,
    AePrintSheet,
    AeScheduleWeek,
    AeSkeletonRows,
    AeSwipe,
    CalendarDrawer,
    LessonFrame,
    NgTemplateOutlet,
  ],
  templateUrl: './timetable-view.html',
  host: { class: 'flex flex-col gap-4' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimetableView {
  private readonly reader = inject(ScheduleReader);
  private readonly school = inject(School);
  private readonly injector = inject(Injector);
  protected readonly page = inject(BrowserPage);
  protected readonly isWide = isWideScreen();
  protected readonly counted = counted;

  readonly owner = input.required<Owner>();
  readonly heading = input.required<string>();

  /** "2027-03-09": the page shows its week, or this day on a phone */
  readonly day = input.required<string>();

  /** The timetable of the person who looks at it: the changes to come are above */
  readonly own = input(false, { transform: booleanAttribute });
  readonly dayChange = output<string>();
  protected readonly isCalendarOpen = signal(false);

  protected readonly now = signal(momentOf(new Date()));
  protected readonly monday = computed(() => mondayOf(this.day()));

  /** Null until the first answer about this owner and this week */
  protected readonly schedule = signal<Schedule | null>(null);
  protected readonly coming = signal<Lesson[] | null>(null);
  protected readonly problem = signal('');

  /** The usual week, only while it is printed */
  private readonly typical = signal<TypicalWeek | null>(null);
  protected readonly isPreparing = signal(false);

  /** The lesson whose detail is open, while the week that is shown has it */
  protected readonly chosenId = signal<string | null>(null);
  protected readonly chosen = computed(
    () => this.find(this.chosenId() ?? '') ?? null,
  );
  protected readonly preview = ({ id }: ScheduleLesson) => {
    const lesson = this.find(id);
    if (lesson) return previewOf(lesson, this.owner().kind);
    const booked = this.booked().find((one) => one.id === id);
    if (booked) return previewOfBooking(booked);
    const detention = this.detentions().find((one) => one.id === id);
    return detention ? previewOfDetention(detention) : null;
  };

  /** What the teacher is asked for elsewhere, this week */
  protected readonly duties = computed(() =>
    (this.schedule()?.duties ?? []).map(describeDuty),
  );

  /** When what is shown was read, once the connection is lost */
  protected readonly readBefore = signal('');
  private readAt = 0;
  private pending = Subscription.EMPTY;

  protected readonly dates = computed(() => {
    const schedule = this.schedule();
    return schedule ? daysOf(schedule, this.monday()) : [];
  });

  /** What keeps the room for something else than a lesson, in the days that are shown */
  private readonly booked = computed(() => {
    const schedule = this.schedule();
    return schedule ? listBookedTimes(schedule, this.dates()) : [];
  });
  private readonly detentions = computed(
    () => this.schedule()?.detentions ?? [],
  );

  /** What is not a lesson, among the lessons of the screen */
  private readonly others = computed<Booked[]>(() => [
    ...this.booked().map((one) => ({ ...one, shown: showBooking(one) })),
    ...this.detentions().map((one) => ({
      ...one,
      shown: showDetention(one, this.isWide()),
    })),
  ]);
  protected readonly week = computed(() => {
    const schedule = this.schedule();
    return schedule && this.withOthers(schedule, this.now(), this.others());
  });

  /** Without the detentions: anybody can read a sheet on a wall */
  protected readonly printed = computed(() => {
    const schedule = this.schedule();
    if (!schedule) return null;
    const typical = this.typical();
    const { name } = this.school.identity() ?? {};
    const week = typical
      ? showTypicalWeek(typical, this.owner().kind)
      : {
          ...this.withOthers(
            schedule,
            null,
            this.booked().map((one) => ({ ...one, shown: showBooking(one) })),
          ),
          title: this.weekName(),
        };
    const hours = [...week.slots, ...week.lessons];
    const length =
      Math.max(...hours.map(({ to }) => to)) -
      Math.min(...hours.map(({ from }) => from));
    return {
      ...week,
      hourHeight: Math.min(SHEET.hour, Math.floor(SHEET.height / length)),
      subtitle: name
        ? `${name}, ${week.title[0].toLowerCase()}${week.title.slice(1)}`
        : week.title[0].toUpperCase() + week.title.slice(1),
    };
  });
  protected readonly printedOn = computed(() => {
    const { day, minute } = this.now();
    return `${formatDay(day)} à ${writeMinute(minute)}`;
  });

  protected readonly weekName = computed(() => {
    const [schedule, dates] = [this.schedule(), this.dates()];
    return schedule
      ? describeWeek(schedule, this.monday(), dates.at(-1))
      : describeWeek({ weeks: [] }, this.monday());
  });
  protected readonly isThisWeek = computed(
    () => this.monday() === mondayOf(this.now().day),
  );

  protected readonly title = computed(() =>
    this.isWide() || !this.own() ? this.heading() : fullDay(this.day()),
  );
  protected readonly subtitle = computed(() => {
    if (this.isWide()) return this.weekName();
    const schedule = this.schedule();
    const day = this.day();
    const text = [
      this.own() ? '' : fullDay(day),
      day === this.now().day ? 'aujourd’hui' : '',
      schedule ? weekLetter(schedule, this.monday()) : '',
      schedule ? describeHours(schedule.lessons, day) : '',
    ]
      .filter(Boolean)
      .join(', ');
    return text && text[0].toUpperCase() + text.slice(1);
  });

  protected readonly changes = computed(() =>
    listChanges(
      this.coming() ?? [],
      this.owner().kind,
      this.now(),
      this.owner().id,
    ),
  );

  protected readonly pickerDays = computed(() =>
    this.dates().map((date) => ({
      label: dayName(date),
      date: String(Number(date.slice(8))),
    })),
  );
  protected readonly chosenIndex = computed(() =>
    this.dates().indexOf(this.day()),
  );
  protected readonly todayIndex = computed(() =>
    this.dates().indexOf(this.now().day),
  );
  protected readonly lines = computed(() =>
    listDay(
      this.schedule()?.lessons ?? [],
      this.owner().kind,
      this.day(),
      this.now(),
      this.others(),
    ),
  );

  /** Before the next lesson of the day: "15 min", "1 h 05" */
  protected readonly startsIn = computed(() => {
    const next = this.lines().find(
      (line) => line.kind === 'lesson' && line.lesson.moment === 'next',
    );
    if (next?.kind !== 'lesson') return undefined;
    return formatHours(Math.round(next.lesson.from * 60) - this.now().minute);
  });

  /**
   * Why there is nothing to read, and when the lessons start again. Null when there are some.
   */
  protected readonly empty = computed(() => {
    const schedule = this.schedule();
    if (!schedule) return null;
    const { lessons, isPublished, closures } = schedule;
    const wide = this.isWide();
    const last = addDays(this.monday(), 6);
    const isUsed = lessons.length > 0 || this.others().length > 0;
    if (wide ? isUsed : this.lines().length) return null;
    const next = lessonAfter(schedule, wide ? last : this.day());
    if (!isPublished && !next && !lessons.length)
      return {
        icon: 'calendar-dots' as const,
        heading: this.own()
          ? 'Votre emploi du temps n’est pas encore publié'
          : 'Cet emploi du temps n’est pas encore publié',
        text: this.own()
          ? 'Il apparaîtra ici dès que l’établissement l’aura terminé. Vous n’avez rien à faire.'
          : 'Il apparaîtra ici après sa publication par la direction.',
        next: null,
      };
    const closure = closureOn(closures, wide ? this.monday() : this.day());
    if (closure?.kind === 'holidays' && next)
      return {
        icon: 'calendar-blank' as const,
        heading: `Reprise le ${fullDay(next.date).toLowerCase()}`,
        text: `${closure.name}. Aucun cours d’ici là.`,
        next: this.describeNext(next),
      };
    const isToday = this.day() === this.now().day;
    return {
      icon: 'calendar-blank' as const,
      heading: wide
        ? 'Aucun cours cette semaine'
        : `Pas de cours ${isToday ? 'aujourd’hui' : 'ce jour-là'}`,
      text: [closure && `${closure.name}.`, !next && 'Aucun cours à venir.']
        .filter(Boolean)
        .join(' '),
      next: next && this.describeNext(next),
    };
  });

  constructor() {
    effect((onCleanup) => {
      const [owner, monday] = [this.owner(), this.monday()];
      untracked(() => {
        this.schedule.set(null);
        this.chosenId.set(null);
        if (this.shownOwner !== owner) this.coming.set(null);
        this.shownOwner = owner;
        this.load(owner, monday);
      });
      onCleanup(() => this.pending.unsubscribe());
    });
    const refresh = () => this.refresh();
    const timer = setInterval(refresh, CLOCK_MS);
    const reconnect = () => this.reload();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', reconnect);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', reconnect);
    });
  }

  private shownOwner: Owner | null = null;

  private withOthers(schedule: Schedule, now: Moment | null, others: Booked[]) {
    const week = showWeek(schedule, this.owner().kind, this.monday(), now);
    const added = others.map(({ shown, date }) => ({
      ...shown,
      day: this.dates().indexOf(date),
    }));
    const known = added.filter(({ day }) => day >= 0);
    return { ...week, lessons: [...week.lessons, ...known] };
  }

  private find(id: string) {
    return this.schedule()?.lessons.find((lesson) => lesson.id === id);
  }

  /** The sheet is drawn before the browser prints it, then the one of the week comes back */
  protected printYear() {
    this.isPreparing.set(true);
    this.problem.set('');
    this.reader
      .readTypical(this.owner())
      .pipe(finalize(() => this.isPreparing.set(false)))
      .subscribe({
        next: (typical) => {
          if (!typical.lessons.length) {
            this.problem.set('L’emploi du temps de l’année est encore vide.');
            return;
          }
          this.typical.set(typical);
          window.addEventListener('afterprint', () => this.typical.set(null), {
            once: true,
          });
          afterNextRender(() => this.page.print(), {
            injector: this.injector,
          });
        },
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected reload() {
    this.load(this.owner(), this.monday());
  }

  protected moveWeek(count: -1 | 1) {
    this.dayChange.emit(addDays(this.monday(), 7 * count));
  }

  /** To the next day where the school is open, in another week if needed */
  protected moveDay(count: -1 | 1) {
    const dates = this.dates();
    const found =
      count > 0
        ? dates.find((date) => date > this.day())
        : dates.filter((date) => date < this.day()).at(-1);
    const weekdays = dates.map((date) => addDays(date, 7 * count));
    const beyond = count > 0 ? weekdays[0] : weekdays.at(-1);
    this.dayChange.emit(found ?? beyond ?? addDays(this.day(), count));
  }

  protected chooseDay(index: number) {
    this.dayChange.emit(this.dates()[index]);
  }

  protected goToday() {
    this.dayChange.emit(this.now().day);
  }

  protected openChange({ id }: LessonChange) {
    const change = this.changes().find((one) => one.id === id);
    if (!change) return;
    this.dayChange.emit(change.heldOn);
    if (this.find(id)) this.chosenId.set(id);
  }

  private refresh() {
    this.now.set(momentOf(new Date()));
    if (!document.hidden && Date.now() - this.readAt > FRESH_MS) this.reload();
  }

  private load(owner: Owner, monday: string) {
    this.pending.unsubscribe();
    this.readAt = Date.now();
    this.problem.set('');
    this.pending = forkJoin({
      schedule: this.reader.read(owner, monday, addDays(monday, 6)),
      coming: this.own() ? this.reader.readChanges(owner) : of(null),
    }).subscribe({
      next: ({ schedule, coming }) => {
        this.schedule.set(schedule);
        this.coming.set(coming);
        this.lastRead = this.now();
        this.readBefore.set('');
      },
      error: (failure: ApiFailure) => this.fail(failure),
    });
  }

  private lastRead = this.now();

  private fail(failure: ApiFailure) {
    if (failure.kind !== 'unreachable' || !this.schedule()) {
      this.schedule.set(null);
      this.problem.set(describeFailure(failure));
      return;
    }
    const { day, minute } = this.lastRead;
    const isToday = day === this.now().day;
    this.readBefore.set(
      `${isToday ? 'aujourd’hui' : `le ${fullDay(day).toLowerCase()}`} à ${writeMinute(minute)}`,
    );
  }

  private describeNext(lesson: Lesson) {
    return {
      when: `${fullDay(lesson.date)}, ${writeMinute(lesson.startMinute)}`,
      ...headingOf(lesson, this.owner().kind),
      room: lesson.rooms.map(({ name }) => name).join(', '),
      day: lesson.date,
    };
  }
}
