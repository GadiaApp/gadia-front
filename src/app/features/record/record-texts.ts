import { BadgeTone, ChoiceOption } from '@gadia/aether-ui';

import { Response } from '@core/api-client';
import { formatDay, formatShortDay, today } from '@shared/dates';
import { nameOf } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import { dayName, fullDay, momentOf, writeMinute } from '../timetable/schedule';

export type RecordOfPupil = Response<'pupil_record.pupil'>;
type FullMeasure = RecordOfPupil['measures'][number];
type OfHandlers = 'heardOn' | 'incidentId';

/** Those who do not handle the measures do not read when the pupil was heard, nor the incident */
export type Measure = Omit<FullMeasure, OfHandlers> &
  Partial<Pick<FullMeasure, OfHandlers>>;
export type Entry = RecordOfPupil['entries'][number];
export type Incident = RecordOfPupil['incidents'][number];
export type FullIncident = Response<'incidents.show'>;
export type Kind = Response<'incidents.settings'>['kinds'][number];
export type Pupil = Measure['pupil'];
export type MeasureType = Measure['type'];
export type Part = Incident['people'][number]['part'];
export type Publication = 'usual' | 'now' | 'held';

/** What a family reads of a measure has the same words as what the school reads */
export type Decided = Pick<
  Measure,
  | 'type'
  | 'startsOn'
  | 'endsOn'
  | 'startMinute'
  | 'endMinute'
  | 'hours'
  | 'suspendedUntil'
  | 'liftedOn'
> & { room: { name: string } | null };

export const MEASURE_NAMES: Record<MeasureType, string> = {
  apology: 'Excuse',
  work: 'Devoir supplémentaire',
  detention: 'Retenue',
  lesson_exclusion: 'Exclusion du cours',
  warning: 'Avertissement',
  reprimand: 'Blâme',
  community_service: 'Mesure de responsabilisation',
  class_exclusion: 'Exclusion temporaire de la classe',
  school_exclusion: 'Exclusion temporaire de l’établissement',
  expulsion: 'Exclusion définitive de l’établissement',
  access_ban: 'Interdiction d’accès, à titre conservatoire',
};

const PUNISHMENT_TYPES: readonly MeasureType[] = [
  'work',
  'detention',
  'apology',
  'lesson_exclusion',
];
const DECISION_TYPES: readonly MeasureType[] = [
  'warning',
  'reprimand',
  'community_service',
  'class_exclusion',
  'school_exclusion',
  'expulsion',
  'access_ban',
];

export const typesOf = (isDecision: boolean) =>
  isDecision ? DECISION_TYPES : PUNISHMENT_TYPES;

export const isPunishment = (type: MeasureType) =>
  PUNISHMENT_TYPES.includes(type);

export const isTemporaryExclusion = (type: MeasureType) =>
  type === 'class_exclusion' || type === 'school_exclusion';

export const isSuspendable = (type: MeasureType) =>
  isTemporaryExclusion(type) ||
  type === 'community_service' ||
  type === 'expulsion';

/** Waits for another offence, and is not carried out for now */
export const isSuspended = ({
  suspendedUntil,
  liftedOn,
}: Pick<Measure, 'suspendedUntil' | 'liftedOn'>) =>
  suspendedUntil !== null && liftedOn === null;

/** Nobody can have come to a detention before its day */
export const isDue = ({ startsOn }: Pick<Measure, 'startsOn'>) =>
  startsOn === null || startsOn <= today();

/** Somebody has to tell what became of it */
export const hasOutcome = (measure: Measure) =>
  ['apology', 'work', 'detention', 'community_service'].includes(
    measure.type,
  ) &&
  ['given', 'done', 'missed'].includes(measure.state) &&
  !isSuspended(measure);

export const DONE_TEXTS: Partial<Record<MeasureType, [string, string]>> = {
  detention: ['Venu', 'Pas venu'],
  community_service: ['Faite', 'Pas faite'],
};

export const outcomeTexts = (type: MeasureType) =>
  DONE_TEXTS[type] ?? ['Rendu', 'Pas rendu'];

export function stateOf(measure: Measure): { label: string; tone: BadgeTone } {
  const [done, missed] = outcomeTexts(measure.type);
  switch (measure.state) {
    case 'prepared':
      return { label: 'À décider', tone: 'warning' };
    case 'cancelled':
      return { label: 'Annulée', tone: 'neutral' };
    case 'done':
      return { label: done, tone: 'success' };
    case 'missed':
      return { label: missed, tone: 'danger' };
    case 'given':
      return hasOutcome(measure)
        ? { label: 'À suivre', tone: 'warning' }
        : { label: 'Donnée', tone: 'neutral' };
  }
}

/** "Mercredi 7 octobre, de 17 h à 18 h, salle 12" */
export function whenOf(measure: Decided) {
  const { startsOn, endsOn, startMinute, endMinute, hours, room } = measure;
  const parts: string[] = [];
  if (hours) parts.push(counted(hours, 'heure'));
  if (startsOn && startMinute !== null && endMinute !== null)
    parts.push(
      `${fullDay(startsOn)}, de ${writeMinute(startMinute)} à ${writeMinute(endMinute)}`,
    );
  else if (startsOn && endsOn && endsOn !== startsOn)
    parts.push(
      `Du ${formatShortDay(startsOn)} au ${formatShortDay(endsOn)} inclus`,
    );
  else if (startsOn)
    parts.push(
      endsOn ? fullDay(startsOn) : `À partir du ${formatShortDay(startsOn)}`,
    );
  if (room) parts.push(room.name);
  if (isSuspended(measure))
    parts.push(
      `avec sursis jusqu’au ${formatDay(measure.suspendedUntil!)}, donc pas exécutée`,
    );
  const text = parts.join(', ');
  return text && text[0].toUpperCase() + text.slice(1);
}

/** Whether the family reads it, for those who write it */
export function shownText({
  isShown,
  shownFrom,
}: Pick<Entry, 'isShown' | 'shownFrom'>) {
  if (isShown) return 'La famille peut le lire';
  if (!shownFrom) return 'Gardé : la famille ne le voit pas';
  const { day, minute } = momentOf(new Date(shownFrom));
  return `La famille le lira ${dayName(day).toLowerCase()} à ${writeMinute(minute)}`;
}

export function signedText({ signatures }: Pick<Entry, 'signatures'>) {
  return signatures.length
    ? `Lu par ${listed(signatures.map(({ guardian }) => nameOf(guardian)))}`
    : 'Pas encore signé';
}

export const ENTRY_NAMES: Record<Entry['kind'], string> = {
  remark: 'Observation',
  praise: 'Encouragement',
  news: 'Information',
};

export const ENTRY_TONES: Record<Entry['kind'], BadgeTone> = {
  remark: 'warning',
  praise: 'success',
  news: 'info',
};

export const PART_NAMES: Record<Part, string> = {
  author: 'Auteur',
  victim: 'Victime',
  witness: 'Témoin',
};

export const PUBLICATIONS: ChoiceOption<Publication>[] = [
  {
    value: 'usual',
    label: 'À l’heure habituelle',
    hint: 'D’ici là, vous pouvez encore corriger.',
  },
  { value: 'now', label: 'Tout de suite' },
  {
    value: 'held',
    label: 'Plus tard',
    hint: 'La famille ne voit rien tant que vous ne le montrez pas.',
  },
];

/** "Lundi 5 octobre à 8 h 05, cour" */
export const placeOf = ({
  happenedOn,
  minute,
  place,
}: Pick<Incident, 'happenedOn' | 'minute' | 'place'>) =>
  [
    fullDay(happenedOn) + (minute === null ? '' : ` à ${writeMinute(minute)}`),
    place,
  ]
    .filter(Boolean)
    .join(', ');
