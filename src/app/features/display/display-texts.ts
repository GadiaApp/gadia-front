import { formatHour } from '@gadia/aether-ui';
import {
  BoardRoom,
  DisplayMoment,
  FreeRoomGroup,
} from '@gadia/aether-ui/displays';

import { counted } from '@shared/texts';

import { DisplayContent } from './display-client';

type Panel = DisplayContent['pages'][number]['panels'][number];
export type PanelOf<Kind extends Panel['kind']> = Extract<
  Panel,
  { kind: Kind }
>;
export type Lesson = PanelOf<'room_lessons'>['lessons'][number];

const FRESH_MS = 10 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const [EARLY, LATE] = [8.5 * 60, 16.5 * 60];

/** "10 h 05", from the minutes since midnight */
export const hourOf = (minute: number) => formatHour(minute / 60);

/** The day and the minute of the school, wherever the device thinks it is */
export function schoolTime(now: number, zone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, value]),
  );
  return {
    day: `${parts['year']}-${parts['month']}-${parts['day']}`,
    minute: Number(parts['hour']) * 60 + Number(parts['minute']),
  };
}

const capitalised = (text: string) => text[0].toUpperCase() + text.slice(1);

const WEEKDAY = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const SHORT = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const withFirst = (text: string) => text.replace(/\b1 (?=\p{L})/u, '1er ');

/** "mardi 9 mars" */
export const longDay = (day: string) =>
  withFirst(WEEKDAY.format(new Date(day)));
const shortDay = (day: string) => withFirst(SHORT.format(new Date(day)));

/** "Mardi 9 mars" */
export const titleDay = (day: string) => capitalised(longDay(day));

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

/** Classes and groups of a lesson. A group whose name says too much is only "Groupe". */
export const classroomOf = (groups: (string | null)[]) =>
  [...new Set(groups.map((name) => name ?? 'Groupe'))].join(', ') || 'Groupe';

export const isFresh = (changedAt: string | null, now: number) =>
  changedAt !== null && now - Date.parse(changedAt) < FRESH_MS;

const KINDS: Record<
  NonNullable<DisplayContent['moment']>['kind'],
  DisplayMoment
> = { break: 'break', meal: 'meal', over: 'over', holidays: 'holidays' };

/** What the header says between the lessons */
export function describeMoment(
  moment: DisplayContent['moment'],
  today: string,
) {
  if (!moment) return { moment: undefined, title: undefined, next: undefined };
  const { kind, name, next } = moment;
  const hour = next && hourOf(next.minute);
  const isTomorrow = next && daysBetween(today, next.day) === 1;
  const texts = {
    break: hour,
    meal: hour,
    over: isTomorrow
      ? `Demain, début à ${hour}`
      : next && `Reprise ${longDay(next.day)} à ${hour}`,
    holidays: next && `${longDay(next.day)} à ${hour}`,
  };
  return {
    moment: KINDS[kind],
    title: name ?? undefined,
    next: texts[kind] ?? undefined,
  };
}

/** The names of substitutes only come when the school shows the teachers */
export const substituteOf = ({
  isSubstituted,
  teachers,
}: Pick<Lesson, 'isSubstituted' | 'teachers'>) =>
  isSubstituted && teachers.length ? teachers.join(', ') : undefined;

type Board = PanelOf<'room_lessons'>;
type Hour = Pick<Lesson, 'startMinute' | 'endMinute'>;

/** In minutes. Nobody needs to read that a lesson ends five minutes before its column. */
const SMALL_GAP = 5;

/** A lesson that only goes a few minutes into an hour is not shown there */
const isDuring = (one: Hour, hour: Hour) =>
  one.startMinute < hour.endMinute - SMALL_GAP &&
  one.endMinute > hour.startMinute + SMALL_GAP;

/**
 * The real time of a lesson, when the title of its column does not say it. A lesson of several hours
 * starts in its first column, and ends in its last one.
 */
function timeIn(one: Hour, hours: Hour[], index: number) {
  const { startMinute, endMinute } = hours[index];
  const [before, after] = [hours[index - 1], hours[index + 1]];
  const starts =
    (index > 0 || one.startMinute > startMinute) &&
    !(before && isDuring(one, before)) &&
    Math.abs(one.startMinute - startMinute) > SMALL_GAP;
  const ends =
    (after !== undefined || one.endMinute < endMinute) &&
    !(after && isDuring(one, after)) &&
    Math.abs(one.endMinute - endMinute) > SMALL_GAP;
  const [from, to] = [hourOf(one.startMinute), hourOf(one.endMinute)];
  if (starts && ends) return `${from} à ${to}`;
  if (starts) return `Dès ${from}`;
  return ends ? `Jusqu’à ${to}` : undefined;
}

/** Names that a cell has room for */
const MOST_NAMES = 4;

function fewOf(names: string[]) {
  const all = [...new Set(names)];
  const left = all.length - MOST_NAMES;
  return left > 0
    ? `${all.slice(0, MOST_NAMES).join(', ')} et ${counted(left, 'autre')}`
    : all.join(', ');
}

/**
 * The pupils still see that their lesson takes place, before anybody has said where. An hour
 * without any stays empty: there is no room that would be free.
 */
function waitingLine({ hours, waiting }: Board): BoardRoom[] {
  const lessons = hours.map((hour, index) => {
    const here = waiting.filter((one) => isDuring(one, hour));
    if (!here.length) return { classroom: '', subject: '', plain: true };
    const times = new Set(here.map((one) => timeIn(one, hours, index)));
    return {
      ...cellOf(here[0]),
      time: times.size === 1 ? [...times][0] : undefined,
      classroom: fewOf(here.map(({ groups }) => classroomOf(groups))),
      subject: fewOf(here.map(({ subject }) => subject)),
      substitute: undefined,
    };
  });
  const isEmpty = lessons.every(({ classroom }) => !classroom);
  return isEmpty ? [] : [{ room: 'À choisir', lessons }];
}

const cellOf = (lesson: Omit<Lesson, 'roomId'>) => ({
  classroom: classroomOf(lesson.groups),
  subject: lesson.subject,
  code: lesson.subjectCode,
  color: lesson.colour,
  cancelled: lesson.isCancelled,
  substitute: substituteOf(lesson),
});

const bookedCell = ({ kind }: Board['taken'][number]) => ({
  classroom: kind === 'closure' ? 'Fermée' : 'Réservée',
  subject: '',
  plain: true,
});

const isTogether = (one: Hour, other: Hour) =>
  one.startMinute < other.endMinute && other.startMinute < one.endMinute;

/** Lessons that a cell has room for, one under the other */
const MOST_LESSONS = 2;

/**
 * What takes place in a room at an hour. Of two things at the same time, a lesson comes before a
 * booking, and a cancelled lesson comes last.
 */
function fillCell({ hours, taken, lessons }: Board, room: string, at: number) {
  const inOrder = [
    ...lessons.filter(({ isCancelled }) => !isCancelled),
    ...taken,
    ...lessons.filter(({ isCancelled }) => isCancelled),
  ].filter((one) => one.roomId === room && isDuring(one, hours[at]));
  const shown = inOrder
    .filter(
      (one, index) =>
        !inOrder.slice(0, index).some((other) => isTogether(one, other)),
    )
    .sort((one, other) => one.startMinute - other.startMinute)
    .slice(0, MOST_LESSONS);
  const isAlone = shown.length === 1;
  const cells = shown.map((one) => ({
    ...('kind' in one ? bookedCell(one) : cellOf(one)),
    time: isAlone ? timeIn(one, hours, at) : hourOf(one.startMinute),
  }));
  return isAlone ? cells[0] : cells.length ? cells : null;
}

/**
 * One line for each room, one column for each hour. A lesson of two hours is in both. Those that
 * wait for a room come last.
 */
export function boardOf(board: Board): BoardRoom[] {
  const known = board.rooms.map(({ id, name }) => ({
    room: name,
    lessons: board.hours.map((_hour, index) => fillCell(board, id, index)),
  }));
  return [...known, ...waitingLine(board)];
}

/** Changes of the day, as they are written on their line */
export function changeRowsOf(
  { changes }: PanelOf<'day_changes'>,
  now: number,
  today: string,
) {
  return changes.map((one) => {
    const { change, movedOn, startMinute, usualStartMinute } = one;
    const isElsewhen = change === 'moved';
    const day = movedOn && movedOn !== today ? `${shortDay(movedOn)}, ` : '';
    return {
      id: one.id,
      time: hourOf(usualStartMinute ?? startMinute),
      classroom: classroomOf(one.groups),
      subject: one.subject,
      change,
      room: one.rooms.join(', ') || undefined,
      text: isElsewhen
        ? `Déplacé ${day ? `au ${day}` : 'à '}${hourOf(startMinute)}`
        : undefined,
      fresh: isFresh(one.changedAt, now),
    };
  });
}

export function freeRoomsOf(
  { sites }: PanelOf<'free_rooms'>,
  rooms: PanelOf<'free_rooms'>['rooms'],
): FreeRoomGroup[] {
  return sites
    .map(({ id, name }) => ({
      label: sites.length > 1 ? name : undefined,
      rooms: rooms
        .filter(({ siteId }) => siteId === id)
        .map((room) => ({
          room: room.name,
          until:
            room.untilMinute === null ? 'ce soir' : hourOf(room.untilMinute),
        })),
    }))
    .filter((group) => group.rooms.length > 0);
}

/** The day only shows when it is another one: "mar. 9 mars, 8 h 00" */
export function coversOf(
  { lessons }: PanelOf<'open_substitutions'>,
  today: string,
) {
  return lessons.map(({ id, day, startMinute, subject, groups, rooms }) => ({
    id,
    time: `${day === today ? '' : `${shortDay(day)}, `}${hourOf(startMinute)}`,
    classroom: classroomOf(groups),
    subject,
    room: rooms.join(', ') || undefined,
  }));
}

/** Farther than this, a number of minutes no longer helps. A train is awaited by its hour. */
const FARTHEST = 90;
const FARTHEST_TRAIN = 6 * 60;

/** What leaves from now on. A display counts the minutes itself between two answers. */
export function departuresOf(
  { departures }: PanelOf<'departures'>,
  now: number,
  zone: string,
) {
  const stations = new Set(departures.map(({ station }) => station));
  return departures.flatMap((one, index) => {
    const minutes = Math.floor((Date.parse(one.at) - now) / 60_000);
    const isTrain = one.mode === 'train';
    if (minutes < -1 || minutes > (isTrain ? FARTHEST_TRAIN : FARTHEST))
      return [];
    const hour = schoolTime(Date.parse(one.at), zone).minute;
    return [
      {
        id: `${index} ${one.at} ${one.line}`,
        line: one.line,
        color: one.color,
        textColor: one.textColor,
        isRound: one.mode === 'tram' || one.mode === 'metro',
        /** Without a colour, the name of a train is a code that no traveller knows */
        isUnnamed: isTrain && !one.color,
        time: isTrain ? hourOf(hour) : undefined,
        destination:
          stations.size > 1
            ? `${one.destination}, depuis ${one.station}`
            : one.destination,
        minutes: Math.max(0, minutes),
        notice: one.notice ?? undefined,
      },
    ];
  });
}

/** "Temps réel. Réseau urbain TBM" */
export function sourceOf({ departures, sources }: PanelOf<'departures'>) {
  const live = departures.filter(({ isLive }) => isLive).length;
  const times = !live
    ? 'Horaires prévus'
    : live < departures.length
      ? 'Temps réel et horaires prévus'
      : 'Temps réel';
  return [times, ...sources].join('. ');
}

export function weatherOf({ moments }: PanelOf<'weather'>) {
  return moments.map(({ hour, sky, temperature }) => ({
    label: hour === null ? 'Maintenant' : hourOf(hour * 60),
    sky,
    temperature,
  }));
}

/** "Source : Météo-France, lue à 14 h 30" */
export function weatherSource({ readAt }: PanelOf<'weather'>, zone: string) {
  if (!readAt) return undefined;
  const { minute } = schoolTime(Date.parse(readAt), zone);
  return `Source : Météo-France, lue à ${hourOf(minute)}`;
}

export function datesOf({ dates }: PanelOf<'next_dates'>) {
  return dates.map(({ id, name, type, day, resumesOn, days }) => ({
    id,
    date: shortDay(day),
    name: type === 'term_end' ? `Fin : ${name}` : name,
    detail: resumesOn ? `Reprise ${longDay(resumesOn)}` : undefined,
    days,
  }));
}

/** "Toute la journée", or the hours of a day */
function describeHours(from: number, to: number) {
  if (from <= EARLY && to >= LATE) return 'Toute la journée';
  if (from <= EARLY) return `Jusqu’à ${hourOf(to)}`;
  if (to >= LATE) return `À partir de ${hourOf(from)}`;
  return `De ${hourOf(from)} à ${hourOf(to)}`;
}

/** When somebody is away. The reason is not known here. */
export function absencesOf(
  { span, absences }: PanelOf<'absent_teachers'>,
  today: string,
) {
  return absences.map((one) => {
    const { startsOn, endsOn, startMinute, endMinute } = one;
    const from = startsOn < today ? 0 : startMinute;
    const until = endsOn > today ? 24 * 60 : endMinute;
    let text = describeHours(from, until);
    if (span === 'week' && startsOn === endsOn)
      text = `${titleDay(startsOn)}. ${describeHours(startMinute, endMinute)}`;
    else if (span === 'week')
      text = `Du ${longDay(startsOn)} au ${longDay(endsOn)}`;
    return { id: one.id, name: `${one.firstName} ${one.lastName}`, text };
  });
}

/** Message in the header, on one line */
export const lineOf = ({ title, text }: { title: string; text: string }) =>
  `${title} : ${text.replace(/\s+/g, ' ')}`;
