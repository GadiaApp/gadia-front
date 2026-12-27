import { UnreachedDevice } from '@gadia/aether-ui/displays';

import { Response } from '@core/api-client';
import { formatMoment } from '@shared/dates';
import { counted } from '@shared/texts';

type State = Response<'alerts.index'>;
export type AlertModel = State['models'][number];
export type Running = NonNullable<State['running']>;
type Display = State['displays'][number];

/** "Hall d’entrée, Étage 2 et 3 autres" */
export function describeReachOf({ displayIds }: AlertModel, all: Display[]) {
  const names = all
    .filter(({ id }) => displayIds.includes(id))
    .map(({ name }) => name);
  if (!names.length) return 'Aucun écran choisi. La direction doit la régler.';
  if (names.length === all.length && all.length > 1)
    return 'Tous les écrans de l’établissement.';
  const rest = names.length - 2;
  if (rest < 1) return `${names.join(', ')}.`;
  return `${names.slice(0, 2).join(', ')} et ${rest} ${rest > 1 ? 'autres' : 'autre'}.`;
}

/** Only the displays that really draw the alert count */
export function describeDelivery({ deliveries }: Running) {
  const shown = deliveries.filter(({ shownAt }) => shownAt).length;
  const total = deliveries.length;
  if (total === 1)
    return shown ? 'L’écran montre l’alerte' : 'L’écran ne montre pas l’alerte';
  return `${counted(shown, 'écran')} sur ${total} ${shown > 1 ? 'montrent' : 'montre'} l’alerte`;
}

/** Places to warn in another way */
export const listUnreached = (
  { deliveries }: Running,
  all: Display[],
): UnreachedDevice[] =>
  deliveries
    .filter(({ shownAt }) => !shownAt)
    .map(({ displayId }) => {
      const display = all.find(({ id }) => id === displayId);
      if (!display)
        return { name: 'Écran retiré', detail: 'Il n’est plus relié' };
      const { name, isOnline, lastSeenAt } = display;
      if (isOnline) return { name, detail: 'En attente de sa réponse' };
      return {
        name,
        detail: lastSeenAt
          ? `Hors ligne. Vu le ${formatMoment(lastSeenAt)}`
          : 'Jamais allumé',
      };
    });
