import { DisplayLayout } from '@gadia/aether-ui/displays';

import { DisplayContent } from './display-client';
import { boardOf } from './display-texts';

type Panel = DisplayContent['pages'][number]['panels'][number];
type Orientation = DisplayContent['display']['orientation'];

/** How much height a panel has */
type Size = 'tall' | 'half' | 'low' | 'portrait';

/**
 * Lines that fit in each kind of panel: a text never gets smaller. A longer list takes several
 * pages.
 */
const CAPACITY: Record<Panel['kind'], Record<Size, number>> = {
  room_lessons: { tall: 7, half: 3, low: 1, portrait: 10 },
  day_changes: { tall: 7, half: 3, low: 2, portrait: 10 },
  free_rooms: { tall: 6, half: 2, low: 2, portrait: 12 },
  open_substitutions: { tall: 7, half: 3, low: 2, portrait: 12 },
  departures: { tall: 6, half: 2, low: 2, portrait: 10 },
  weather: { tall: 1, half: 1, low: 1, portrait: 1 },
  absent_teachers: { tall: 6, half: 2, low: 1, portrait: 10 },
  messages: { tall: 3, half: 1, low: 1, portrait: 5 },
  next_dates: { tall: 4, half: 2, low: 1, portrait: 4 },
  image: { tall: 1, half: 1, low: 1, portrait: 1 },
  broken: { tall: 1, half: 1, low: 1, portrait: 1 },
};

function sizeOf(
  layout: DisplayLayout,
  index: number,
  orientation: Orientation,
): Size {
  if (orientation === 'portrait') {
    if (layout === 'one') return 'portrait';
    if (index === 0) return 'tall';
    return layout === 'two' ? 'half' : 'low';
  }
  return layout === 'three' && index > 0 ? 'half' : 'tall';
}

export const capacityOf = (
  kind: Panel['kind'],
  layout: DisplayLayout,
  index: number,
  orientation: Orientation,
) => CAPACITY[kind][sizeOf(layout, index, orientation)];

function countLines(panel: Panel) {
  switch (panel.kind) {
    case 'room_lessons':
      return boardOf(panel).length;
    case 'day_changes':
      return panel.changes.length;
    case 'free_rooms':
      return panel.rooms.length;
    case 'open_substitutions':
      return panel.lessons.length;
    case 'departures':
      return panel.departures.length;
    case 'absent_teachers':
      return panel.absences.length;
    case 'messages':
      return panel.messages.length;
    case 'next_dates':
      return panel.dates.length;
    default:
      return 1;
  }
}

/** Pages that the longest list of a page needs */
export const countTurns = (
  {
    layout,
    panels,
  }: Pick<DisplayContent['pages'][number], 'layout' | 'panels'>,
  orientation: Orientation,
) =>
  Math.max(
    1,
    ...panels.map((panel, index) =>
      Math.ceil(
        countLines(panel) / capacityOf(panel.kind, layout, index, orientation),
      ),
    ),
  );
