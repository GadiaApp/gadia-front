import { DisplayLayout } from '@gadia/aether-ui/displays';

import { countTurns } from './capacity';
import { DisplayContent } from './display-client';
import { lineOf } from './display-texts';

type Panel = DisplayContent['pages'][number]['panels'][number];
type Message = DisplayContent['messages']['page'][number];

/** A panel whose content is too old to be trusted */
export type ShownPanel =
  | Panel
  | { id: string; kind: 'old'; former: Panel['kind'] };

export interface ShownPage {
  id: string;
  seconds: number;
  layout: DisplayLayout;
  panels: ShownPanel[];

  /** Alone on its page */
  message?: Pick<Message, 'title' | 'text'>;
}

const TURN_SECONDS = 10;
const MESSAGE_SECONDS = 15;

/** A longer line does not fit in the header when nothing moves */
export const HEADER_LENGTH = 140;

/** What is only true for a while: a wrong room is worse than none */
const SHORT_LIVED: Panel['kind'][] = [
  'room_lessons',
  'day_changes',
  'free_rooms',
  'absent_teachers',
  'open_substitutions',
  'departures',
  'weather',
];

const isCurrent =
  (now: number) =>
  ({ endsAt }: { endsAt: string }) =>
    Date.parse(endsAt) > now;

const isTooLong = (message: Message) => lineOf(message).length > HEADER_LENGTH;

/** Messages of the header, on one line. On a still screen, the long ones have their own page. */
export const headerLines = (
  { messages, display }: Pick<DisplayContent, 'messages' | 'display'>,
  now: number,
) =>
  messages.header
    .filter(isCurrent(now))
    .filter((message) => !display.isStill || !isTooLong(message))
    .map(lineOf);

/**
 * Pages that follow each other, with the messages that have their own at the end. Without the
 * network, the pages that are too old are left out, unless nothing else is left.
 */
export function listShownPages(
  { pages, messages, display }: DisplayContent,
  { now, isOld }: { now: number; isOld: boolean },
): ShownPage[] {
  const known = pages.map((page) => ({
    ...page,
    seconds: Math.max(
      page.seconds,
      TURN_SECONDS * countTurns(page, display.orientation),
    ),
    panels: page.panels.map((panel): ShownPanel => {
      if (panel.kind === 'messages')
        return { ...panel, messages: panel.messages.filter(isCurrent(now)) };
      if (!isOld || !SHORT_LIVED.includes(panel.kind)) return panel;
      return { id: panel.id, kind: 'old', former: panel.kind };
    }),
  }));
  const long = display.isStill ? messages.header.filter(isTooLong) : [];
  const alone = [...messages.page, ...long]
    .filter(isCurrent(now))
    .map(({ id, title, text }): ShownPage => ({
      id: `message ${id}`,
      seconds: MESSAGE_SECONDS,
      layout: 'one',
      panels: [],
      message: { title, text },
    }));
  const valid = known.filter(({ panels }) =>
    panels.some(({ kind }) => kind !== 'old'),
  );
  const shown = [...valid, ...alone];
  return shown.length ? shown : known.slice(0, 1);
}
