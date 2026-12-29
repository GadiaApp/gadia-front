import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeCheckbox,
  AeEmptyState,
  AeField,
  AeInput,
  AeRadioGroup,
  AeRowEditor,
  AeSkeletonRows,
  AeToaster,
  EditedRow,
} from '@gadia/aether-ui';
import { AeWeekOutline } from '@gadia/aether-ui/timetable';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { SchoolYear } from '@core/school-years';
import { injectChange } from '@shared/change';
import { counted, formatHours, listed } from '@shared/texts';

import { DAY_NAMES, writeMinute } from '../timetable/schedule';
import {
  closesAfternoon,
  commonest,
  DayRow,
  KINDS,
  outlineOf,
  problemsOf,
  readTime,
  reopen,
  rowsOf,
  slotsOf,
  USUAL_DAY,
  WeekPlan,
  withoutAfternoon,
  writeTime,
} from './week-plan';

const WORKING_DAYS = [1, 2, 3, 4, 5];
const [WEDNESDAY, SATURDAY] = [3, 6];
const COLUMNS = [
  { key: 'kind', label: 'Type', options: KINDS },
  { key: 'from', label: 'Début', type: 'time' as const },
  { key: 'to', label: 'Fin', type: 'time' as const },
];

type Steps = Response<'school_hours.slots'>['stepsPerHour'];
type InsideStarts = Response<'school_hours.slots'>['insideStarts'];

const STEPS: { value: Steps; label: string }[] = [
  { value: 1, label: 'Des heures de cours entières' },
  { value: 2, label: 'Des demi-heures' },
  { value: 4, label: 'Des quarts d’heure' },
];

const INSIDE_STARTS: { value: InsideStarts; label: string; hint: string }[] = [
  {
    value: 'never',
    label: 'Jamais',
    hint: 'Tous les cours commencent avec une heure de cours.',
  },
  {
    value: 'uneven',
    label: 'Seulement un cours qui ne dure pas des heures entières',
    hint: 'Deux cours d’1 h 30 peuvent se suivre. Un cours d’une heure commence toujours avec une heure de cours.',
  },
  {
    value: 'always',
    label: 'Toujours',
    hint: 'Un cours d’une heure peut aussi être à cheval sur deux heures.',
  },
];

/** Longest time that a lesson can count for */
const MOST_COUNTED = 600;
const USUAL_MINUTES = 55;

const isCount = (text: string) =>
  /^\d+$/.test(text) && Number(text) > 0 && Number(text) <= MOST_COUNTED;

/**
 * The hours of the lessons, day by day. Nothing is sent before the person saves: a day is often
 * wrong while it is being typed.
 */
@Component({
  selector: 'gadia-slots-form',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeCheckbox,
    AeEmptyState,
    AeField,
    AeInput,
    AeRadioGroup,
    AeRowEditor,
    AeSkeletonRows,
    AeWeekOutline,
  ],
  templateUrl: './slots-form.html',
  host: { class: 'flex flex-col gap-5' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SlotsForm {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  protected readonly change = injectChange();
  protected readonly counted = counted;
  protected readonly formatHours = formatHours;
  protected readonly columns = COLUMNS;

  readonly year = input.required<SchoolYear>();
  readonly saved = output<void>();

  /** Null until the first answer */
  protected readonly origin = signal<{
    version: number;
    plan: WeekPlan;
    steps: Steps;
    insideStarts: InsideStarts;
  } | null>(null);
  protected readonly plan = linkedSignal<WeekPlan>(
    () => this.origin()?.plan ?? new Map(),
  );
  /** How many parts an hour of lesson is cut in: a lesson can then last an hour and a half */
  protected readonly steps = linkedSignal<Steps>(
    () => this.origin()?.steps ?? 1,
  );
  /** When a lesson can start inside an hour, once the hours are cut */
  protected readonly insideStarts = linkedSignal<InsideStarts>(
    () => this.origin()?.insideStarts ?? 'uneven',
  );
  protected readonly insideChoices = INSIDE_STARTS;
  protected readonly stepChoices = computed(() =>
    STEPS.map(({ value, label }) => ({
      value,
      label,
      hint: `Un cours dure ${listed([1, 2, 3].map((count) => this.lengthOf(count, value)))}, etc.`,
    })),
  );
  protected readonly problem = signal('');

  /** How many lessons of the drafts no longer fit in what was sent */
  protected readonly lost = signal(0);

  protected readonly canChange = computed(() => this.year().state !== 'over');
  readonly isChanged = computed(
    () =>
      this.steps() !== (this.origin()?.steps ?? 1) ||
      this.insideStarts() !== (this.origin()?.insideStarts ?? 'uneven') ||
      JSON.stringify([...this.plan()]) !==
        JSON.stringify([...(this.origin()?.plan ?? [])]),
  );
  protected readonly isEmpty = computed(() =>
    [...this.plan().values()].every((rows) => !rows.length),
  );

  protected readonly weekdays = computed(() => [...this.plan().keys()]);
  protected readonly hasSaturday = computed(() => this.plan().has(SATURDAY));
  protected readonly chosen = signal(0);
  protected readonly weekday = computed(
    () => this.weekdays().at(this.chosen()) ?? WORKING_DAYS[0],
  );
  protected readonly dayName = computed(() => DAY_NAMES[this.weekday() - 1]);
  protected readonly outline = computed(() =>
    [...this.plan()].map(([weekday, rows]) =>
      outlineOf(DAY_NAMES[weekday - 1], rows),
    ),
  );

  protected readonly rows = computed(
    () => this.plan().get(this.weekday()) ?? [],
  );
  protected readonly problems = computed(() => problemsOf(this.rows()));
  protected readonly isClosed = computed(() => closesAfternoon(this.rows()));
  protected readonly hasLesson = computed(() =>
    this.rows().some(({ kind }) => kind === 'lesson'),
  );

  /** The hours of the day during which any lesson can start, whatever the rule of the school */
  protected readonly insides = computed(() =>
    this.rows().flatMap((row, index) => {
      const [from, to] = [readTime(row.from), readTime(row.to)];
      if (row.kind !== 'lesson' || from === null || to === null) return [];
      const label = `De ${writeMinute(from)} à ${writeMinute(to)}`;
      return [{ index, label, isOpen: row.inside === 'yes' }];
    }),
  );

  /** What was taken away from a day by closing its afternoon */
  private readonly closed = new Map<number, DayRow[]>();

  private readonly lessons = computed(() =>
    [...this.plan().values()]
      .flat()
      .filter(({ kind, from, to }) => kind === 'lesson' && from && to),
  );
  protected readonly length = computed(
    () =>
      commonest(
        this.lessons().map(
          ({ from, to }) => (readTime(to) ?? 0) - (readTime(from) ?? 0),
        ),
      ) ?? USUAL_MINUTES,
  );
  protected readonly count = linkedSignal(
    () => commonest(this.lessons().map((row) => row.counted)) ?? '60',
  );
  protected readonly isCountWrong = computed(() => !isCount(this.count()));

  /** The next line starts where the last one ends */
  protected readonly blank = computed<EditedRow>(() => {
    const counts = { kind: 'lesson', counted: this.count() };
    const from = readTime(this.rows().at(-1)?.to ?? '');
    const to = (from ?? 0) + this.length();
    if (from === null || to >= 24 * 60) return { ...counts, from: '', to: '' };
    return { ...counts, from: writeTime(from), to: writeTime(to) };
  });

  /** Why the hours cannot be saved yet */
  protected readonly missing = computed(() => {
    const wrong = this.outline().filter(({ problem }) => problem);
    if (wrong.length)
      return `À corriger : ${listed(wrong.map(({ label }) => label.toLowerCase()))}.`;
    return this.isCountWrong() ? 'À corriger : la durée comptée.' : '';
  });

  constructor() {
    effect(() => {
      this.year();
      untracked(() => {
        this.origin.set(null);
        this.chosen.set(0);
        this.load();
      });
    });
  }

  protected load() {
    const { id } = this.year();
    this.problem.set('');
    this.lost.set(0);
    this.closed.clear();
    this.api.call('school_hours.slots', { params: { id } }).subscribe({
      next: ({ version, slots, stepsPerHour: steps, insideStarts }) => {
        if (id !== this.year().id) return;
        const known = slots.map(({ weekday }) => weekday);
        const weekdays = [...new Set([...WORKING_DAYS, ...known])].sort();
        const plan = new Map(
          weekdays.map((weekday) => [weekday, rowsOf(slots, weekday)]),
        );
        this.origin.set({ version, plan, steps, insideStarts });
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected fill() {
    this.write(
      WORKING_DAYS.map((weekday) => [
        weekday,
        weekday === WEDNESDAY ? withoutAfternoon(USUAL_DAY) : USUAL_DAY,
      ]),
    );
  }

  protected edit(rows: (EditedRow | DayRow)[]) {
    this.write([[this.weekday(), rows as DayRow[]]]);
  }

  protected openInside(at: number, isOpen: boolean) {
    this.edit(
      this.rows().map((row, index) =>
        index === at ? { ...row, inside: isOpen ? 'yes' : undefined } : row,
      ),
    );
  }

  private lengthOf(count: number, steps: number) {
    return formatHours(Math.round((count * Number(this.count())) / steps));
  }

  protected addSaturday() {
    this.write([[SATURDAY, []]]);
    this.chosen.set(this.weekdays().indexOf(SATURDAY));
  }

  protected closeAfternoon(isClosed: boolean) {
    const [weekday, rows] = [this.weekday(), this.rows()];
    if (isClosed) {
      this.closed.set(weekday, rows);
      this.write([[weekday, withoutAfternoon(rows)]]);
      return;
    }
    const model =
      this.closed.get(weekday) ??
      [...this.plan().values()].find(
        (day) => day.length && !closesAfternoon(day),
      ) ??
      USUAL_DAY;
    this.write([[weekday, reopen(rows, model)]]);
  }

  /** A day whose afternoon is closed stays so */
  protected copy() {
    const rows = this.rows();
    const others = [...this.plan()].filter(
      ([weekday]) => weekday !== this.weekday(),
    );
    this.write(
      others.map(([weekday, day]) => [
        weekday,
        closesAfternoon(day) ? withoutAfternoon(rows) : rows,
      ]),
    );
    this.toaster.show(
      `${this.dayName()} est copié sur les autres jours. Il reste à enregistrer.`,
      { tone: 'success' },
    );
  }

  protected countFor(text: string) {
    const value = text.trim();
    if (isCount(value))
      this.write(
        [...this.plan()].map(([weekday, rows]) => [
          weekday,
          rows.map((row) => ({ ...row, counted: value })),
        ]),
      );
    this.count.set(value);
  }

  protected reset() {
    this.plan.set(this.origin()!.plan);
    this.steps.set(this.origin()!.steps);
    this.insideStarts.set(this.origin()!.insideStarts);
    this.lost.set(0);
    this.change.problem.set('');
  }

  protected save(acceptsUnplaced = false) {
    const { id } = this.year();
    const { version } = this.origin()!;
    const body = {
      version,
      slots: slotsOf(this.plan()),
      stepsPerHour: this.steps(),
      insideStarts: this.insideStarts(),
      acceptsUnplaced,
    };
    this.lost.set(0);
    this.change.send(
      this.api.call('school_hours.update_slots', { params: { id }, body }),
      ({ unplaced }) => {
        const lost = counted(unplaced, 'séance est', 'séances sont');
        this.toaster.show(
          unplaced
            ? `Horaires enregistrés. ${lost} à placer de nouveau.`
            : 'Horaires enregistrés.',
          { tone: 'success' },
        );
        this.load();
        this.saved.emit();
      },
      (failure) => {
        if (failure.code !== 'E_LESSONS_OFF_GRID')
          return describeFailure(failure);
        this.lost.set(failure.count ?? 1);
        return '';
      },
    );
  }

  private write(days: (readonly [number, DayRow[]])[]) {
    const next = [...new Map([...this.plan(), ...days])];
    this.plan.set(new Map(next.sort(([one], [other]) => one - other)));
  }
}
