import { hourOf } from '@features/display/display-texts';
import { Response } from '@core/api-client';
import { formatDay, formatMoment } from '@shared/dates';
import { counted } from '@shared/texts';

export type Display = Response<'displays.index'>[number];
export type Page = Display['pages'][number];
export type PanelKind =
  Response<'displays.preview'>['pages'][number]['panels'][number]['kind'];
export type ChosenKind = Exclude<PanelKind, 'broken'>;
export type Target = Response<'display_messages.index'>['displays'][number];
export type Message = Response<'display_messages.index'>['messages'][number];

/**
 * A kind of panel added to the API does not compile until it has a name here.
 */
export const PANEL_NAMES: Record<ChosenKind, string> = {
  room_lessons: 'Cours par salle',
  day_changes: 'Changements du jour',
  free_rooms: 'Salles libres',
  messages: 'Messages',
  next_dates: 'Prochaines dates',
  image: 'Image ou affiche',
  absent_teachers: 'Professeurs absents',
  open_substitutions: 'Remplacements à prendre',
  departures: 'Transports',
  weather: 'Météo',
};

export const nameOfPanel = (kind: string) =>
  PANEL_NAMES[kind as ChosenKind] ?? 'Panneau inconnu';

const MOMENTS: Record<Page['moment'], string> = {
  always: '',
  morning: 'le matin',
  afternoon: 'l’après-midi',
  range: '',
};

export const secondsOf = (seconds: number) =>
  seconds === 60 ? '1 min' : `${seconds} s`;

/** "15 s, le matin" */
export function describePage({
  seconds,
  moment,
  fromMinute,
  untilMinute,
}: Pick<Page, 'seconds' | 'moment' | 'fromMinute' | 'untilMinute'>) {
  const range =
    fromMinute !== null && untilMinute !== null
      ? `de ${hourOf(fromMinute)} à ${hourOf(untilMinute)}`
      : MOMENTS[moment];
  return [secondsOf(seconds), range].filter(Boolean).join(', ');
}

/** "Bâtiment B, 2e étage. 2 panneaux : cours par salle, messages" */
export function describeDisplay(display: Display) {
  const { place, kind, pages } = display;
  const kinds = [
    ...new Set(pages.flatMap(({ panels }) => panels.map((one) => one.kind))),
  ];
  const names = kinds.map((one) => nameOfPanel(one).toLowerCase()).join(', ');
  const content =
    kind === 'door'
      ? 'Porte de salle'
      : pages.length > 1
        ? `${counted(pages.length, 'page')} à la suite : ${names}`
        : `${counted(pages[0]?.panels.length ?? 0, 'panneau', 'panneaux')} : ${names}`;
  return [place, content, describePower(display)].filter(Boolean).join('. ');
}

/** "Éteint : établissement fermé", or nothing for a display that is on as usual */
export function describePower({ power }: Pick<Display, 'power'>) {
  if (power.reason === 'manual')
    return power.isOff
      ? 'Éteint à la main jusqu’à minuit'
      : 'Allumé à la main jusqu’à minuit';
  if (power.reason === 'closed') return 'Éteint : établissement fermé';
  return power.isOff ? 'Éteint à cette heure' : '';
}

export function describeLastSeen({
  isOnline,
  lastSeenAt,
}: Pick<Display, 'isOnline' | 'lastSeenAt'>) {
  if (isOnline) return 'En ce moment';
  return lastSeenAt ? formatMoment(lastSeenAt) : 'Jamais';
}

export const PLACES: Record<Message['place'], string> = {
  header: 'Bandeau',
  page: 'Page à part',
  urgent: 'Plein écran',
};

/** "Bandeau. Tous les écrans. Du 8 mars 2027 au 11 mars 2027" */
export function describeMessage(
  { place, displayIds, startsAt, endsAt }: Message,
  displays: Target[],
) {
  const names = displays
    .filter(({ id }) => displayIds.includes(id))
    .map(({ name }) => name);
  const where = displayIds.length
    ? names.join(', ') || 'Écrans retirés'
    : 'Tous les écrans';
  const day = (date: string) =>
    formatDay(new Date(date).toLocaleDateString('sv'));
  const when = endsAt
    ? `Du ${day(startsAt)} au ${day(endsAt)}`
    : `Depuis le ${formatMoment(startsAt)}`;
  return `${PLACES[place]}. ${where}. ${when}`;
}

/** Displays that are off never show an urgent message sent now */
export function describeOff(chosen: Pick<Target, 'isOff'>[]) {
  const off = chosen.filter(({ isOff }) => isOff).length;
  if (!off) return '';
  return off > 1
    ? `${off} écrans sont éteints en ce moment : ils ne le montreront pas.`
    : 'Un écran est éteint en ce moment : il ne le montrera pas.';
}

/** "3 écrans le montreront tout de suite. L’écran hors ligne le recevra à son retour." */
export function describeReach(chosen: Pick<Target, 'isOnline'>[]) {
  const online = chosen.filter(({ isOnline }) => isOnline).length;
  const offline = chosen.length - online;
  if (!chosen.length) return 'Aucun écran ne le montrera.';
  const first = online
    ? `${counted(online, 'écran')} le ${online > 1 ? 'montreront' : 'montrera'} dans la minute.`
    : '';
  const second = !offline
    ? ''
    : offline > 1
      ? `Les ${offline} écrans hors ligne le recevront à leur retour.`
      : 'L’écran hors ligne le recevra à son retour.';
  return [first, second].filter(Boolean).join(' ');
}

/** 510 from "08:30". Null when nothing is written. */
export function readTime(text: string): number | null {
  const [hours, minutes] = text.split(':').map(Number);
  return Number.isInteger(hours) && Number.isInteger(minutes)
    ? hours * 60 + minutes
    : null;
}

/** "08:30" from 510 */
export const writeTime = (minute: number | null) =>
  minute === null
    ? ''
    : [Math.floor(minute / 60), minute % 60]
        .map((part) => String(part).padStart(2, '0'))
        .join(':');
