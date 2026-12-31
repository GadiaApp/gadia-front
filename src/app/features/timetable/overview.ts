import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeCheckbox,
  AeEmptyState,
  AeIcon,
  AeIconButton,
  AeInput,
  AeSearchField,
  AeSegmentedControl,
  AeSkeletonRows,
} from '@gadia/aether-ui';
import {
  AeOverviewSheet,
  AeOverviewTable,
  AeOverviewWeek,
  AePrintSheet,
  OverviewCourse,
  OverviewRow,
} from '@gadia/aether-ui/timetable';
import { EMPTY, forkJoin, Subscription } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { BrowserPage } from '@core/browser-page';
import { describeFailure } from '@core/error-messages';
import { School } from '@core/school';
import { SchoolYears } from '@core/school-years';
import { formatDay, today } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';
import { counted, plain } from '@shared/texts';

import {
  Choices,
  hoursOf,
  isFreeAt,
  listRows,
  OverviewKind,
  showFree,
} from './overview-rows';
import {
  addDays,
  closureOn,
  daysOf,
  describeWeek,
  fullDay,
  lessonAfter,
  momentOf,
  mondayOf,
  readDay,
  Schedule,
  weekdayOf,
  weekLetter,
  writeMinute,
} from './schedule';

const KINDS = [
  { value: 'classe', label: 'Classes' },
  { value: 'professeur', label: 'Professeurs' },
  { value: 'salle', label: 'Salles' },
];
const VIEWS = [
  { value: 'jour', label: 'Jour' },
  { value: 'semaine', label: 'Semaine' },
];

interface LineTexts {
  kind: OverviewKind;
  label: string;
  search: string;
  none: string;
  one: string;
  free: string;
  freeMany: string;
  freeNone: string;
  address: string;
}

/** What the page says of its lines, by the word of its address */
const LINES: Record<string, LineTexts> = {
  classe: {
    kind: 'group',
    label: 'Classe',
    search: 'Chercher une classe',
    none: 'Aucune classe trouvée',
    one: 'classe',
    free: 'classe libre',
    freeMany: 'classes libres',
    freeNone: 'Aucune classe libre',
    address: '/emploi-du-temps/classes',
  },
  professeur: {
    kind: 'teacher',
    label: 'Professeur',
    search: 'Chercher un professeur',
    none: 'Aucun professeur trouvé',
    one: 'professeur',
    free: 'professeur libre',
    freeMany: 'professeurs libres',
    freeNone: 'Aucun professeur libre',
    address: '/emploi-du-temps/professeurs',
  },
  salle: {
    kind: 'room',
    label: 'Salle',
    search: 'Chercher une salle',
    none: 'Aucune salle trouvée',
    one: 'salle',
    free: 'salle libre',
    freeMany: 'salles libres',
    freeNone: 'Aucune salle libre',
    address: '/emploi-du-temps/salles',
  },
};

interface Known {
  schedule: Schedule;
  choices: Choices;
}

/** The levels of the classes, and the types of the rooms */
interface Sorting {
  levels: Response<'levels.index'>;
  types: Response<'room_types.index'>;
  rooms: Response<'rooms.index'>;
}

import { LessonFrame } from './lesson-frame';
import { previewOf } from './lesson-texts';
import { listBookedTimes, previewOfBooking } from './room-bookings';

/**
 * Every class, teacher or room of the school, for a day or a week, and who is free at an hour.
 */
@Component({
  selector: 'gadia-overview',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeCheckbox,
    AeEmptyState,
    AeIcon,
    AeIconButton,
    AeInput,
    AeOverviewSheet,
    AeOverviewTable,
    AeOverviewWeek,
    AePrintSheet,
    AeSearchField,
    AeSegmentedControl,
    AeSkeletonRows,
    LessonFrame,
    PageLayout,
  ],
  templateUrl: './overview.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Overview {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly years = inject(SchoolYears);
  private readonly school = inject(School);
  protected readonly page = inject(BrowserPage);
  protected readonly kinds = KINDS;
  protected readonly views = VIEWS;
  protected readonly fullDay = fullDay;
  protected readonly counted = counted;

  readonly par = input<string>();
  readonly vue = input<string>();
  readonly jour = input<string>();

  protected readonly by = computed(() =>
    this.par() && this.par()! in LINES ? this.par()! : 'classe',
  );
  protected readonly lines = computed(() => LINES[this.by()]);
  protected readonly isWeek = computed(() => this.vue() === 'semaine');
  protected readonly asked = computed(() => readDay(this.jour()) ?? today());
  protected readonly monday = computed(() => mondayOf(this.asked()));

  /** Null until the first answer about this week */
  protected readonly known = signal<Known | null>(null);
  private readonly sorting = signal<Sorting | null>(null);
  private readonly levelOf = signal(new Map<string, string>());
  protected readonly problem = signal('');

  protected readonly search = signal('');
  protected readonly levelId = signal('');
  protected readonly subjectId = signal('');
  protected readonly typeId = signal('');
  protected readonly freeAt = signal<number | null>(null);
  protected readonly onlyFree = signal(false);

  protected readonly dates = computed(() => {
    const known = this.known();
    return known ? daysOf(known.schedule, this.monday()) : [];
  });

  /** A day when the school is closed all year gives the first of the week */
  protected readonly day = computed(() => {
    const [asked, dates] = [this.asked(), this.dates()];
    return dates.includes(asked) ? asked : (dates.at(0) ?? asked);
  });
  protected readonly isThisWeek = computed(
    () => this.monday() === mondayOf(today()),
  );
  protected readonly period = computed(() => {
    const { schedule } = this.known() ?? {};
    const weeks = schedule ?? { weeks: [] };
    if (this.isWeek())
      return describeWeek(weeks, this.monday(), this.dates().at(-1));
    return [fullDay(this.day()), weekLetter(weeks, this.monday())]
      .filter(Boolean)
      .join(', ');
  });

  protected readonly hours = computed(() => {
    const { schedule } = this.known() ?? {};
    return schedule ? this.writeHours(schedule, this.day()) : [];
  });
  protected readonly weekDays = computed(() => {
    const { schedule } = this.known() ?? {};
    if (!schedule) return [];
    return this.dates().map((date) => ({
      label: fullDay(date),
      hours: this.writeHours(schedule, date),
    }));
  });

  private readonly all = computed<OverviewRow[]>(() => {
    const known = this.known();
    if (!known) return [];
    const days = this.isWeek() ? this.dates() : [this.day()];
    return listRows(known.schedule, known.choices, this.lines().kind, days);
  });

  private readonly subjectsOf = computed(() => {
    const found = new Map<string, Set<string>>();
    for (const { teachers, subject } of this.known()?.schedule.lessons ?? [])
      for (const { id } of teachers)
        found.set(id, (found.get(id) ?? new Set()).add(subject.id));
    return found;
  });
  protected readonly subjects = computed(() => {
    const lessons = this.known()?.schedule.lessons ?? [];
    const found = new Map(lessons.map(({ subject }) => [subject.id, subject]));
    return [...found.values()].sort((one, other) =>
      one.name.localeCompare(other.name, 'fr'),
    );
  });
  protected readonly levels = computed(() => {
    const used = new Set(this.levelOf().values());
    return (this.sorting()?.levels ?? []).filter(({ id }) => used.has(id));
  });
  protected readonly types = computed(() => this.sorting()?.types ?? []);

  private readonly found = computed(() => {
    const text = plain(this.search().trim());
    return this.all().filter(
      ({ id, label }) => plain(label).includes(text) && this.isKept(id),
    );
  });

  /** The hour that is asked, while it exists that day */
  protected readonly hour = computed(() => {
    const hour = this.freeAt();
    return this.isWeek() || hour === null || hour >= this.hours().length
      ? null
      : hour;
  });
  private readonly free = computed(() => {
    const hour = this.hour();
    return hour === null
      ? []
      : this.found().filter((row) => isFreeAt(row, hour));
  });
  protected readonly freeText = computed(() => {
    const [hour, { free, freeMany, freeNone }] = [this.hour(), this.lines()];
    if (hour === null) return '';
    const count = this.free().length;
    const found = count ? counted(count, free, freeMany) : freeNone;
    return `${found} à ${this.hours()[hour]}`;
  });
  protected readonly rows = computed(() => {
    const hour = this.hour();
    if (hour === null) return this.found();
    const rows = this.onlyFree() ? this.free() : this.found();
    return rows.map((row) => showFree(row, hour));
  });

  protected readonly empty = computed(() => {
    const { schedule } = this.known() ?? {};
    if (!schedule || schedule.lessons.length || this.booked().length)
      return null;
    const next = lessonAfter(schedule, addDays(this.monday(), 6));
    if (!schedule.isPublished && !next)
      return {
        heading: 'Aucun emploi du temps publié',
        text: 'Les cours apparaîtront ici après la publication par la direction.',
        next: null,
      };
    const closure = closureOn(schedule.closures, this.monday());
    const period =
      closure &&
      `${closure.name}, du ${formatDay(closure.startsOn)} au ${formatDay(closure.endsOn)}.`;
    const back = next && `Reprise le ${fullDay(next.date).toLowerCase()}.`;
    return {
      heading: 'Aucun cours cette semaine',
      text: [period, back].filter(Boolean).join(' '),
      next: next?.date ?? null,
    };
  });

  /** The lesson whose detail is open, while the week that is shown has it */
  protected readonly chosenId = signal<string | null>(null);
  protected readonly chosen = computed(
    () => this.find(this.chosenId() ?? '') ?? null,
  );
  private readonly booked = computed(() => {
    const { schedule } = this.known() ?? {};
    return schedule ? listBookedTimes(schedule, this.dates()) : [];
  });
  protected readonly week = viewChild<AeOverviewWeek>('week');
  protected readonly preview = (id: string) => {
    const lesson = this.find(id);
    if (lesson) return previewOf(lesson, this.lines().kind);
    const booked = this.booked().find((one) => one.id === id);
    return booked ? previewOfBooking(booked) : null;
  };

  protected readonly printedOn = computed(() => {
    const { day, minute } = momentOf(new Date());
    return this.known() ? `${formatDay(day)} à ${writeMinute(minute)}` : '';
  });
  protected readonly printedDetail = computed(() =>
    [
      this.school.identity()?.name,
      counted(this.rows().length, this.lines().one),
    ]
      .filter(Boolean)
      .join(', '),
  );

  private pending = Subscription.EMPTY;

  constructor() {
    this.api
      .call('levels.index')
      .pipe(takeUntilDestroyed())
      .subscribe({ next: (levels) => this.sort({ levels }), error: () => {} });
    forkJoin({
      types: this.api.call('room_types.index'),
      rooms: this.api.call('rooms.index'),
    })
      .pipe(takeUntilDestroyed())
      .subscribe({ next: (sorting) => this.sort(sorting), error: () => {} });
    effect((onCleanup) => {
      this.monday();
      untracked(() => {
        this.known.set(null);
        this.load();
      });
      onCleanup(() => this.pending.unsubscribe());
    });
    effect((onCleanup) => {
      const [monday, years] = [this.monday(), this.years.all()];
      const friday = addDays(monday, 4);
      const year = years?.find(
        ({ startsOn, endsOn }) => startsOn <= friday && monday <= endsOn,
      );
      const read = year
        ? this.api.call('groups.overview', { params: { id: year.id } })
        : EMPTY;
      const pending = read.subscribe({
        next: ({ groups }) =>
          this.levelOf.set(
            new Map(groups.map((one) => [one.id, one.level.id])),
          ),
        error: () => {},
      });
      onCleanup(() => pending.unsubscribe());
    });
  }

  protected load() {
    const monday = this.monday();
    const [from, to] = [monday, addDays(monday, 6)];
    this.pending.unsubscribe();
    this.problem.set('');
    this.pending = forkJoin({
      schedule: this.api.call('schedules.school', { query: { from, to } }),
      choices: this.api.call('schedules.choices', { query: { day: from } }),
    }).subscribe({
      next: (known) => {
        this.known.set(known);
        this.leaveWeekend();
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected choose(change: { par?: string | null; vue?: string | null }) {
    if (change.par !== undefined) this.search.set('');
    this.change(change);
  }

  protected goTo(day: string) {
    this.change({ jour: day === today() ? null : day });
  }

  protected moveWeek(count: -1 | 1) {
    this.goTo(addDays(this.day(), 7 * count));
  }

  protected goToday() {
    this.goTo(today());
  }

  protected chooseHour(text: string) {
    this.freeAt.set(text === '' ? null : Number(text));
  }

  protected open({ id }: OverviewRow) {
    void this.router.navigate([this.lines().address, id], {
      queryParams: { jour: this.day() === today() ? null : this.day() },
    });
  }

  protected press({ id }: OverviewCourse) {
    this.chosenId.set(id === this.chosenId() ? null : (id ?? null));
  }

  /** To the lessons at the same time, where this one was picked */
  protected goBack() {
    this.chosenId.set(null);
    this.week()?.reopen();
  }

  private find(id: string) {
    return this.known()?.schedule.lessons.find((lesson) => lesson.id === id);
  }

  protected clear() {
    this.search.set('');
    this.levelId.set('');
    this.subjectId.set('');
    this.typeId.set('');
    this.onlyFree.set(false);
  }

  private writeHours({ slots }: Schedule, day: string) {
    return hoursOf(slots, day).map(({ startMinute }) =>
      writeMinute(startMinute),
    );
  }

  /** The filters are only a help: without their answer, the page still works */
  private sort(more: Partial<Sorting>) {
    this.sorting.update((known) => ({
      levels: [],
      types: [],
      rooms: [],
      ...known,
      ...more,
    }));
  }

  private isKept(id: string) {
    switch (this.lines().kind) {
      case 'group': {
        const levelId = this.levelId();
        return !levelId || this.levelOf().get(id) === levelId;
      }
      case 'teacher': {
        const subjectId = this.subjectId();
        return !subjectId || Boolean(this.subjectsOf().get(id)?.has(subjectId));
      }
      case 'room': {
        const typeId = this.typeId();
        const room = this.sorting()?.rooms.find((one) => one.id === id);
        return !typeId || Boolean(room?.typeIds.includes(typeId));
      }
    }
  }

  /** On a Sunday, the week that is over interests nobody */
  private leaveWeekend() {
    const day = today();
    if (this.jour() || weekdayOf(day) < 6 || this.dates().includes(day)) return;
    this.goTo(addDays(this.monday(), 7));
  }

  private change(queryParams: Record<string, string | null | undefined>) {
    void this.router.navigate([], {
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
