import { Surroundings } from '@features/display/display-page';
import { ShownPage } from '@features/display/shown-pages';

import { ChosenKind } from './display-names';

type Panel = ShownPage['panels'][number];

const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** What is around a page that is not on a real display */
export const surroundingsOf = (
  school: { name: string | null; logo: string | null } | null,
): Surroundings => ({
  zone: ZONE,
  school: { name: school?.name ?? null, logo: school?.logo ?? null },
  display: {
    name: '',
    place: null,
    kind: 'hall',
    orientation: 'landscape',
    theme: 'light',
    isStill: true,
  },
  weekKind: null,
  moment: null,
  messages: { header: [], page: [], urgent: null },
});

const lesson = (values: object) => ({
  id: 'lesson',
  startMinute: 480,
  endMinute: 535,
  subject: 'Français',
  subjectCode: 'FRA',
  colour: 3,
  groups: ['2de B'],
  isCancelled: false,
  teachers: [],
  isSubstituted: false,
  changedAt: null,
  ...values,
});

const POSTER = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#5f3fd9"/><circle cx="300" cy="320" r="150" fill="#fff"/><rect x="120" y="580" width="360" height="50" rx="25" fill="#fff"/></svg>',
)}`;

const inMinutes = (count: number) =>
  new Date(Date.now() + (count + 1) * 60_000).toISOString();

/** Invented content, to recognise each kind of panel in the list */
const SAMPLES: Record<ChosenKind, object> = {
  room_lessons: {
    taken: [],
    waiting: [],
    hours: [
      { startMinute: 480, endMinute: 535 },
      { startMinute: 540, endMinute: 595 },
    ],
    rooms: [
      { id: '1', name: 'B201' },
      { id: '2', name: 'B202' },
      { id: '3', name: 'B203' },
    ],
    lessons: [
      lesson({ roomId: '1' }),
      lesson({ roomId: '2', subject: 'Anglais', colour: 6, groups: ['1re C'] }),
      lesson({ roomId: '3', isCancelled: true }),
      lesson({ roomId: '3', startMinute: 540, endMinute: 595, colour: 9 }),
    ],
  },
  day_changes: {
    hasLessonsLeft: true,
    changes: [
      { change: 'cancelled', rooms: [] },
      { change: 'room', rooms: ['A105'] },
      { change: 'substitute', rooms: ['B204'] },
    ].map((one, index) => ({
      ...lesson({ id: String(index) }),
      movedOn: null,
      usualStartMinute: null,
      ...one,
    })),
  },
  free_rooms: {
    isOpen: true,
    sites: [{ id: '1', name: 'Principal' }],
    rooms: ['A101', 'A104', 'B203'].map((name) => ({
      id: name,
      name,
      siteId: '1',
      untilMinute: 660,
    })),
  },
  messages: {
    messages: [
      { id: '1', title: 'Photos de classe', text: 'Jeudi, au gymnase.' },
      { id: '2', title: 'Club échecs', text: 'Mardi à 12 h 15, salle A104.' },
    ].map((one) => ({ ...one, endsAt: '2100-01-01T00:00:00Z' })),
  },
  next_dates: {
    dates: [
      {
        id: '1',
        name: 'Vacances de printemps',
        type: 'closure',
        day: '2027-04-10',
        resumesOn: '2027-04-26',
        days: 12,
      },
    ],
  },
  image: {
    image: {
      url: POSTER,
      alt: 'Exemple d’affiche',
      heading: null,
      text: null,
      until: null,
    },
  },
  open_substitutions: {
    lessons: [
      { startMinute: 780, groups: ['2de A'], rooms: ['B207'] },
      { startMinute: 835, groups: ['2de E'], rooms: ['A105'] },
    ].map((one) => ({
      ...one,
      id: String(one.startMinute),
      day: '2027-03-09',
      endMinute: one.startMinute + 55,
      subject: 'Anglais',
    })),
  },
  departures: {
    isAvailable: true,
    sources: ['Réseau de la ville'],
    departures: [
      {
        line: 'A',
        mode: 'tram',
        color: '#831f82',
        destination: 'Gare',
        at: inMinutes(4),
      },
      {
        line: '4',
        mode: 'other',
        color: '#00638f',
        destination: 'Centre-ville',
        at: inMinutes(12),
      },
    ].map((one) => ({
      ...one,
      textColor: '#ffffff',
      station: 'Lycée',
      isLive: true,
      notice: null,
    })),
  },
  weather: {
    isAvailable: true,
    town: 'Votre ville',
    readAt: '2027-03-09T07:00:00Z',
    moments: [
      { hour: null, sky: 'bright', temperature: 9 },
      { hour: 12, sky: 'sun', temperature: 14 },
      { hour: 17, sky: 'rain', temperature: 12 },
    ],
  },
  absent_teachers: {
    span: 'today',
    absences: [
      {
        id: '1',
        firstName: 'Prénom',
        lastName: 'Nom',
        startsOn: '2027-03-09',
        startMinute: 0,
        endsOn: '2027-03-09',
        endMinute: 1440,
      },
    ],
  },
};

export const samplePage = (kind: ChosenKind): ShownPage => ({
  id: kind,
  seconds: 15,
  layout: 'one',
  panels: [{ id: kind, kind, ...SAMPLES[kind] } as Panel],
});
