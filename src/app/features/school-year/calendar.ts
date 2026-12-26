import { TimelineRow } from '@gadia/aether-ui';

import { Response } from '@core/api-client';
import { formatShortDay, Period } from '@shared/dates';
import { listed } from '@shared/texts';

export type YearDetails = Response<'school_years.show'>;
export type Plan = YearDetails['termPlans'][number];
export type Closure = YearDetails['closures'][number];
export type Level = Response<'levels.index'>[number];

/** Term of a plan that is being written. A new one has no identifier. */
export interface TermDraft extends Period {
  id?: string;
  name: string;
}

/** Plan that is being written. A new one has no identifier. */
export interface PlanDraft {
  id: string | null;
  name: string;
  version: number;
  levelIds: string[];
  terms: TermDraft[];
}

export type PlanModel = 'trimesters' | 'semesters';

const DAY = 86_400_000;
const LONGEST_GAP = 8;

/** Days between two terms, weekend included, that nobody finds strange */
const daysBetween = (from: string, until: string) =>
  (Date.parse(until) - Date.parse(from)) / DAY;

const MODELS: Record<
  PlanModel,
  { name: string; terms: [string, string, string][] }
> = {
  trimesters: {
    name: 'Trimestres',
    terms: [
      ['1er trimestre', '', '11-30'],
      ['2e trimestre', '12-01', '03-05'],
      ['3e trimestre', '03-06', '06-30'],
    ],
  },
  semesters: {
    name: 'Semestres',
    terms: [
      ['1er semestre', '', '01-21'],
      ['2e semestre', '01-24', '06-30'],
    ],
  },
};

/**
 * Usual terms of a year that starts in September: the school then corrects their dates.
 */
export function proposePlan(
  model: PlanModel,
  { startsOn, endsOn }: Period,
  levelIds: string[],
): PlanDraft {
  const first = Number(startsOn.slice(0, 4));
  const within = (day: string) => {
    const date = `${day < '08' ? first + 1 : first}-${day}`;
    if (date < startsOn) return startsOn;
    return date > endsOn ? endsOn : date;
  };
  const { name, terms } = MODELS[model];
  return {
    id: null,
    name,
    version: 1,
    levelIds,
    terms: terms.map(([term, from, until]) => ({
      name: term,
      startsOn: from ? within(from) : startsOn,
      endsOn: within(until),
    })),
  };
}

export const modelName = (model: PlanModel) => MODELS[model].name;

/** The plan of the first level of the school comes first */
export function sortPlans(plans: Plan[], levels: Level[]) {
  const rank = ({ levelIds }: Plan) => {
    const index = levels.findIndex(({ id }) => levelIds.includes(id));
    return index < 0 ? levels.length : index;
  };
  return [...plans].sort((a, b) => rank(a) - rank(b));
}

/** What is wrong with a term, in a sentence. "shared" is what it has in common with another. */
export interface TermProblem {
  index: number;
  text: string;
  shared: Period | null;
}

/**
 * Finds the terms that the API would refuse.
 */
export function findProblems(terms: TermDraft[], year: Period): TermProblem[] {
  return terms.flatMap((term, index) => {
    const { startsOn, endsOn } = term;
    const at = (text: string, shared: Period | null = null) => [
      { index, text, shared },
    ];
    if (!startsOn || !endsOn) return at('Donnez les deux dates.');
    if (endsOn < startsOn) return at('La fin est avant le début.');
    if (startsOn < year.startsOn || endsOn > year.endsOn)
      return at('Ces dates sont en dehors de l’année scolaire.');
    const other = terms
      .slice(0, index)
      .find((one) => one.startsOn <= endsOn && one.endsOn >= startsOn);
    if (!other) return [];
    const shared = {
      startsOn: startsOn > other.startsOn ? startsOn : other.startsOn,
      endsOn: endsOn < other.endsOn ? endsOn : other.endsOn,
    };
    return at(
      `Commence avant la fin du ${other.name}, le ${formatShortDay(other.endsOn)}.`,
      shared,
    );
  });
}

/** Sums up the problems of a plan above its buttons */
export function summarize([first]: TermProblem[]) {
  if (!first) return '';
  if (!first.shared) return first.text;
  const { startsOn, endsOn } = first.shared;
  return startsOn === endsOn
    ? `Deux périodes se chevauchent le ${formatShortDay(startsOn)}.`
    : `Deux périodes se chevauchent du ${formatShortDay(startsOn)} au ${formatShortDay(endsOn)}.`;
}

/** Whether more than a week goes by without any term before this one */
export function hasGapBefore(terms: TermDraft[], index: number) {
  const [before, term] = [terms[index - 1], terms[index]];
  if (!before?.endsOn || !term.startsOn) return false;
  return daysBetween(before.endsOn, term.startsOn) > LONGEST_GAP;
}

/** "Du 17 octobre au 1er novembre", or "Le 11 novembre" */
export const describeDays = ({ startsOn, endsOn }: Period) =>
  startsOn === endsOn
    ? `Le ${formatShortDay(startsOn)}`
    : `Du ${formatShortDay(startsOn)} au ${formatShortDay(endsOn)}`;

/** Names of the levels, in the order of the school */
export const nameLevels = (levels: Level[], ids: string[]) =>
  listed(levels.filter(({ id }) => ids.includes(id)).map(({ name }) => name));

export const CLOSURE_KINDS: { value: Closure['kind']; label: string }[] = [
  { value: 'holidays', label: 'Vacances' },
  { value: 'public_holiday', label: 'Jour férié' },
  { value: 'bridge', label: 'Pont' },
];

/** "1er", from "1er trimestre", and "2", from "Trimestre 2" */
const shorten = (name: string) =>
  name.split(' ').find((word) => /^\d/.test(word)) ?? name;

const drawDays = ({ startsOn, endsOn }: Period) => ({
  from: startsOn,
  to: endsOn,
});

function drawPlan(plan: PlanDraft, levels: Level[], year: Period): TimelineRow {
  const { name, levelIds, terms } = plan;
  const drawn = terms.filter(
    ({ startsOn, endsOn }) => startsOn && startsOn <= endsOn,
  );
  const shared = findProblems(terms, year).flatMap((one) => one.shared ?? []);
  return {
    label: nameLevels(levels, levelIds),
    detail: name,
    bars: [
      ...drawn.map((term) => ({
        name: term.name,
        short: shorten(term.name),
        ...drawDays(term),
      })),
      ...shared.map((days) => ({
        name: 'Chevauchement',
        tone: 'conflict' as const,
        ...drawDays(days),
      })),
    ],
  };
}

/**
 * The year on one drawing: the terms of each level, the levels without any, and the days
 * without lessons.
 */
export function drawYear(
  year: Period,
  plans: PlanDraft[],
  alone: Level[],
  levels: Level[],
  closures: Closure[],
): TimelineRow[] {
  const closed: TimelineRow = {
    label: 'Fermetures',
    namesBelow: true,
    bars: closures.map((closure) => ({
      name: closure.name,
      tone: 'closed',
      ...drawDays(closure),
    })),
  };
  return [
    ...plans
      .filter(({ levelIds }) => levelIds.length)
      .map((plan) => drawPlan(plan, levels, year)),
    ...alone.map(({ name }) => ({
      label: name,
      bars: [],
      missing: 'Sans découpage',
    })),
    ...(closures.length ? [closed] : []),
  ];
}
