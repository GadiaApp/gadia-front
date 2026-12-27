import { DisplayContent } from './display-client';

export type Lesson = NonNullable<DisplayContent['door']>['lessons'][number];

export const NOW = Date.parse('2027-03-09T08:58:00Z');
const LATER = '2027-03-09T17:00:00Z';

export const CONTENT: DisplayContent = {
  digest: 'd1',
  alert: null,
  zone: 'Europe/Paris',
  release: '1',
  school: { name: 'Lycée Marguerite-Yourcenar', logo: null },
  display: {
    name: 'Hall',
    place: 'Bâtiment B',
    kind: 'hall',
    orientation: 'landscape',
    theme: 'light',
    isStill: true,
  },
  isOff: false,
  weekKind: 'a',
  moment: null,
  pages: [
    {
      id: 'p1',
      layout: 'one',
      seconds: 15,
      panels: [{ id: 'n1', kind: 'messages', messages: [] }],
    },
  ],
  door: null,
  messages: { header: [], page: [], urgent: null },
};

export const message = (id: string, text = 'Texte', endsAt = LATER) => ({
  id,
  title: `Titre ${id}`,
  text,
  place: 'header' as const,
  startsAt: '2027-03-09T07:00:00Z',
  endsAt,
});

export const lesson = (values: Partial<Lesson> = {}): Lesson => ({
  id: 'l1',
  startMinute: 600,
  endMinute: 655,
  subject: 'Français',
  subjectCode: 'FRA',
  colour: 3,
  groups: ['2de B'],
  isCancelled: false,
  teachers: [],
  isSubstituted: false,
  changedAt: null,
  left: null,
  ...values,
});
