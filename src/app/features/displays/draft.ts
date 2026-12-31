import { capacityOf } from '@features/display/capacity';
import { Response } from '@core/api-client';
import { Api } from '@core/api.types';

import { ChosenKind, Display, Page } from './display-names';

export type Settings = Page['panels'][number]['settings'];

export interface DraftPanel {
  kind: ChosenKind;
  settings: Settings;
}

export interface DraftPage extends Pick<
  Page,
  'layout' | 'seconds' | 'moment' | 'fromMinute' | 'untilMinute'
> {
  /** Starts with "new" until the page is saved */
  id: string;

  /** Always three, so that nothing is lost when the layout changes */
  panels: DraftPanel[];
}

export type Room = Response<'rooms.index'>[number];
export type Layout = Page['layout'];

/** The only lengths that the API accepts */
type Seconds = Api['displays.update']['body']['pages'][number]['seconds'];

export const PANEL_COUNTS: Record<Layout, number> = {
  one: 1,
  two: 2,
  three: 3,
};
export const SECONDS = [10, 15, 20, 30, 60];

const FIRST_SETTINGS: Record<ChosenKind, Settings> = {
  room_lessons: { roomIds: [], hours: 2, showsTeachers: false },
  day_changes: {},
  free_rooms: { siteId: null },
  messages: {},
  next_dates: {},
  image: { alt: '', heading: null, text: null, until: null },
  absent_teachers: { span: 'today' },
  open_substitutions: {},
  departures: { stationIds: [] },
  weather: {},
};

export const newPanel = (kind: ChosenKind): DraftPanel => ({
  kind,
  settings: { ...FIRST_SETTINGS[kind] },
});

const fill = (panels: DraftPanel[]) =>
  [
    ...panels,
    newPanel('messages'),
    newPanel('next_dates'),
    newPanel('messages'),
  ].slice(0, 3);

let count = 0;
export const newPage = (panel = newPanel('next_dates')): DraftPage => ({
  id: `new ${++count}`,
  layout: 'one',
  seconds: 15,
  moment: 'always',
  fromMinute: null,
  untilMinute: null,
  panels: fill([panel]),
});

export const readPages = ({ pages }: Pick<Display, 'pages'>): DraftPage[] =>
  pages.map(({ panels, ...page }) => ({
    ...page,
    panels: fill(
      panels.map(({ kind, settings }) => ({
        kind: kind as ChosenKind,
        settings,
      })),
    ),
  }));

export const usedPanels = ({ layout, panels }: DraftPage) =>
  panels.slice(0, PANEL_COUNTS[layout]);

/** As the API wants them. A new page has no identifier yet. */
export const writePages = (pages: DraftPage[]) =>
  pages.map((page) => ({
    ...(page.id.startsWith('new') ? {} : { id: page.id }),
    layout: page.layout,
    seconds: page.seconds as Seconds,
    moment: page.moment,
    fromMinute: page.fromMinute,
    untilMinute: page.untilMinute,
    panels: usedPanels(page),
  }));

/** What stops a page from being drawn, or nothing */
export function findMissing(page: DraftPage) {
  for (const { kind, settings } of usedPanels(page)) {
    if (kind === 'room_lessons' && !settings.roomIds?.length)
      return 'Choisissez les salles à montrer.';
    if (kind === 'departures' && !settings.stationIds?.length)
      return 'Choisissez les arrêts à montrer.';
    if (kind === 'image' && !settings.imageId) return 'Ajoutez une image.';
    if (kind === 'image' && !settings.alt?.trim())
      return 'Dites ce que montre l’image.';
  }
  const { moment, fromMinute, untilMinute } = page;
  if (moment !== 'range') return '';
  if (fromMinute === null || untilMinute === null)
    return 'Choisissez les heures de cette page.';
  return fromMinute < untilMinute ? '' : 'La page doit finir après son début.';
}

/** Turns that the rooms of a panel need: a text never gets smaller to fit */
export function countRoomTurns(
  { layout, panels }: DraftPage,
  index: number,
  orientation: Display['orientation'],
) {
  const { kind, settings } = panels[index];
  const rooms = kind === 'room_lessons' ? (settings.roomIds?.length ?? 0) : 0;
  return Math.ceil(rooms / capacityOf(kind, layout, index, orientation));
}

/** Half of the rooms stay, and the others go to a new page like this one */
export function splitRooms(page: DraftPage, index: number) {
  const ids = page.panels[index].settings.roomIds ?? [];
  const middle = Math.ceil(ids.length / 2);
  const withRooms = (roomIds: string[]) =>
    page.panels.map((panel, at) =>
      at === index
        ? { ...panel, settings: { ...panel.settings, roomIds } }
        : panel,
    );
  return [
    { ...page, panels: withRooms(ids.slice(0, middle)) },
    { ...page, id: newPage().id, panels: withRooms(ids.slice(middle)) },
  ];
}

export const turnSeconds = (pages: DraftPage[]) =>
  pages.reduce((total, { seconds }) => total + seconds, 0);
