import { Calculation, STAGES } from './calculation-texts';

export type CalculationView = 'settings' | 'progress' | 'outcome';

export const isUnderWay = ({ state }: Calculation) =>
  state === 'waiting' || state === 'running' || state === 'stopping';

/** What to show of the last calculation of a draft */
export function viewOf(last: Calculation | null): CalculationView {
  if (!last || last.state === 'accepted') return 'settings';
  return isUnderWay(last) ? 'progress' : 'outcome';
}

export type OutcomeKind =
  | 'complete'
  | 'impossible'
  | 'stopped'
  | 'late'
  | 'failed';

/** Without an answer, it either used all its time or stopped before: nobody knows why */
export function outcomeOf(calculation: Calculation): OutcomeKind {
  const { state, outcome, startedAt, endedAt, maxSeconds } = calculation;
  if (state === 'failed') return 'failed';
  if (outcome === 'complete' || outcome === 'impossible') return outcome;
  const lasted = Date.parse(endedAt ?? startedAt) - Date.parse(startedAt);
  return lasted < maxSeconds * 1000 ? 'stopped' : 'late';
}

/** The search for causes is only shown while it goes on: it is often skipped */
export function stepsOf({ stage }: Calculation) {
  const shown = STAGES.filter(
    ({ id }) => id !== 'explaining' || stage === 'explaining',
  );
  return {
    steps: shown.map(({ name, detail }) => ({ title: name, detail })),
    current: Math.max(
      0,
      shown.findIndex(({ id }) => id === stage),
    ),
  };
}

const DURATIONS = [
  { seconds: 600, label: '10 minutes' },
  { seconds: 1800, label: '30 minutes' },
  { seconds: 3600, label: '1 heure' },
];

export const USUAL_SECONDS = 1800;

/** "30 minutes", also for a limit of the service that is not in the list */
export const writeDuration = (seconds: number) =>
  DURATIONS.find((one) => one.seconds === seconds)?.label ??
  `${Math.max(1, Math.round(seconds / 60))} minutes`;

/** The service decides how long a calculation can last */
export function durationsUpTo(most: number) {
  const allowed = DURATIONS.filter(({ seconds }) => seconds <= most);
  return allowed.length
    ? allowed
    : [{ seconds: most, label: writeDuration(most) }];
}
