import { counted, formatHours, listed } from '@shared/texts';

import { DAY_NAMES, writeMinute } from '../timetable/schedule';
import { readTime, writeTime } from '../hours/week-plan';
import { HoursRule, Rules } from './hours-plan';

export type LimitRow = Rules['limits'][number];
export type LimitKind = LimitRow['kind'];
export type SubjectLimit = Rules['subjectLimits'][number];
export type Gap = Rules['gaps'][number];
export type Audience = LimitRow['audience'];

const SPACE = '\u00a0';

/** In hours, as a time of the day, or as a number of half-days */
type Unit = 'hours' | 'time' | 'half_days';

interface LimitText {
  kind: LimitKind;
  label: string;
  unit: Unit;
  say: (value: number) => string;

  /** For somebody who does not follow the value of the school, and has none */
  lifted: string;
}

const halfDays = (count: number, rest: string) =>
  `${count}${SPACE}demi-journée${count > 1 ? 's' : ''} ${rest}`;

/** In the order of the page */
export const LIMITS: LimitText[] = [
  {
    kind: 'day_minutes',
    label: 'Heures de cours par jour, au plus',
    unit: 'hours',
    say: (value) => `${formatHours(value)} par jour au plus`,
    lifted: 'heures par jour sans limite',
  },
  {
    kind: 'half_day_minutes',
    label: 'Heures de cours par demi-journée, au plus',
    unit: 'hours',
    say: (value) => `${formatHours(value)} par demi-journée au plus`,
    lifted: 'heures par demi-journée sans limite',
  },
  {
    kind: 'day_span',
    label: 'Durée de présence par jour, au plus',
    unit: 'hours',
    say: (value) => `${formatHours(value)} de présence par jour au plus`,
    lifted: 'présence par jour sans limite',
  },
  {
    kind: 'worked_half_days',
    label: 'Demi-journées de cours par semaine, au plus',
    unit: 'half_days',
    say: (value) => halfDays(value, 'de cours au plus'),
    lifted: 'demi-journées de cours sans limite',
  },
  {
    kind: 'free_half_days',
    label: 'Demi-journées libres par semaine, au moins',
    unit: 'half_days',
    say: (value) =>
      halfDays(value, value > 1 ? 'libres au moins' : 'libre au moins'),
    lifted: 'aucune demi-journée libre demandée',
  },
  {
    kind: 'first_start',
    label: 'Début du premier cours, au plus tôt',
    unit: 'time',
    say: (value) => `pas avant ${writeMinute(value)}`,
    lifted: 'premier cours à toute heure',
  },
  {
    kind: 'last_end',
    label: 'Fin du dernier cours, au plus tard',
    unit: 'time',
    say: (value) => `pas après ${writeMinute(value)}`,
    lifted: 'dernier cours à toute heure',
  },
];

const textOf = (kind: LimitKind) => LIMITS.find((one) => one.kind === kind)!;

/** "5 h par jour au plus" */
export const sayLimit = ({ kind, value }: Pick<LimitRow, 'kind' | 'value'>) =>
  value === null ? textOf(kind).lifted : textOf(kind).say(value);

/** What the field shows: "5.5", "08:55" or "2" */
export function writeValue(unit: Unit, value: number | null) {
  if (value === null) return '';
  if (unit === 'time') return writeTime(value);
  return String(unit === 'hours' ? value / 60 : value);
}

/** Null when nothing is typed, and undefined when it means nothing */
export function readValue(unit: Unit, text: string): number | null | undefined {
  const typed = text.trim().replace(',', '.');
  if (!typed) return null;
  if (unit === 'time') return readTime(typed) ?? undefined;
  const value = Number(typed);
  if (unit === 'half_days')
    return Number.isInteger(value) && value >= 0 && value <= 14
      ? value
      : undefined;
  const minutes = Math.round(value * 60);
  return minutes > 0 && minutes <= 24 * 60 ? minutes : undefined;
}

export const DEGREES = [
  { value: 'required', label: 'Obligatoire' },
  { value: 'wished', label: 'Souhaité' },
];

export const WEEKS = [
  { value: 'all', label: 'Toutes les semaines' },
  { value: 'a', label: 'Semaine A' },
  { value: 'b', label: 'Semaine B' },
];

/** "Lundi, de 8 h à 9 h 50" */
export const sayHours = ({ weekday, startMinute, endMinute }: HoursRule) =>
  `${DAY_NAMES[weekday - 1]}, de ${writeMinute(startMinute)} à ${writeMinute(endMinute)}`;

export const GAPS: { kind: Gap['kind']; label: string }[] = [
  { kind: 'no_follow', label: 'Jamais juste après' },
  { kind: 'half_day', label: 'Une demi-journée d’écart au moins' },
  { kind: 'day', label: 'Un jour d’écart au moins' },
  { kind: 'two_days', label: 'Deux jours d’écart au moins' },
  { kind: 'before', label: 'Dans cet ordre dans la semaine' },
];

export function sayGap(
  { kind, subjectId, otherSubjectId }: Gap,
  nameOf: (id: string) => string,
) {
  const [first, second] = [nameOf(subjectId), nameOf(otherSubjectId)];
  switch (kind) {
    case 'no_follow':
      return `${second}, jamais juste après ${first}`;
    case 'before':
      return `${first}, puis ${second}`;
    default:
      return `${first} et ${second}`;
  }
}

function sayDay({ dayLessons, dayMinutes }: SubjectLimit) {
  const lessons =
    dayLessons === 1
      ? 'Une fois par jour au plus'
      : dayLessons && `${dayLessons} fois par jour au plus`;
  const minutes = dayMinutes && `${formatHours(dayMinutes)} par jour au plus`;
  return (
    [lessons, minutes].filter(Boolean).join(', ') || 'Sans limite par jour'
  );
}

/** The subjects that share the same limit make one line */
export interface SubjectRule {
  title: string;
  detail: string;
  isRequired: boolean;
  limits: SubjectLimit[];
}

export function groupLimits(
  limits: SubjectLimit[],
  subjectName: (id: string) => string,
  groupName: (id: string) => string,
): SubjectRule[] {
  const rules = new Map<string, SubjectLimit[]>();
  for (const limit of limits) {
    const { groupId, dayLessons, dayMinutes, isRequired } = limit;
    const key = [groupId, dayLessons, dayMinutes, isRequired].join(' ');
    rules.set(key, [...(rules.get(key) ?? []), limit]);
  }
  return [...rules.values()].map((same) => {
    const [first] = same;
    const names = same.map(({ subjectId }) => subjectName(subjectId));
    const subjects = listed(
      names.sort((one, other) => one.localeCompare(other, 'fr')),
    );
    return {
      title: sayDay(first),
      detail: first.groupId
        ? `${subjects}, pour ${groupName(first.groupId)}`
        : subjects,
      isRequired: first.isRequired,
      limits: same,
    };
  });
}

/** "2 indisponibilités, 5 h par jour au plus" */
export function sayException(hours: HoursRule[], limits: LimitRow[]) {
  const texts = LIMITS.flatMap(({ kind }) =>
    limits.filter((one) => one.kind === kind).map(sayLimit),
  );
  if (hours.length) texts.unshift(counted(hours.length, 'indisponibilité'));
  const text = texts.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
