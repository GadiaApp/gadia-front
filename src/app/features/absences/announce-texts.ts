import { Announced, periodOf } from '../family/family-texts';

/** What a family says on the telephone */
export type Kind = Announced['length'] | 'late' | 'early';

type Period = NonNullable<ReturnType<typeof periodOf>>;

/**
 * Somebody who arrives late is away since the morning, and somebody who leaves early is away
 * until the evening. Null while something is missing.
 */
export function announcedPeriod(
  kind: Kind,
  { day, from, to, ...rest }: Omit<Announced, 'length'>,
): Period | null {
  if (kind === 'late')
    return to
      ? periodOf({ ...rest, length: 'hours', day, from: '00:00', to })
      : null;
  if (kind === 'early') {
    const start = periodOf({
      ...rest,
      length: 'hours',
      day,
      from,
      to: '23:59',
    });
    return start && { ...start, endMinute: 1440 };
  }
  return periodOf({ ...rest, length: kind, day, from, to });
}

/** How an absence ends, when somebody knows it better than the roll calls */
export type End = 'unchanged' | 'arrived' | 'expected' | 'whole';

const minuteOf = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/**
 * Minute when an absence ends, or null for one that nobody changes. "problem" says what does not
 * go: a pupil cannot have arrived later than now.
 */
export function endOf(
  end: End,
  time: string,
  { startMinute, now }: { startMinute: number; now: number | null },
): { until: number | null; problem?: string } {
  if (end === 'unchanged') return { until: null };
  if (end === 'whole') return { until: 1440 };
  if (!time) return { until: null, problem: 'Indiquez l’heure.' };
  const until = minuteOf(time);
  if (until <= startMinute)
    return { until: null, problem: 'Cette heure vient avant l’absence.' };
  if (now !== null && end === 'arrived' && until > now)
    return { until: null, problem: 'Cette heure n’est pas encore passée.' };
  if (now !== null && end === 'expected' && until <= now)
    return { until: null, problem: 'Cette heure est déjà passée.' };
  return { until };
}
