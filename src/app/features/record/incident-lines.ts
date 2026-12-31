import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeBadge,
  AeButton,
  AeLine,
  AeLines,
  AeLineText,
} from '@gadia/aether-ui';

import { nameOf } from '@shared/person-name';

import { Incident, PART_NAMES, placeOf } from './record-texts';

/**
 * Incidents with what happened, and where they are handled
 */
@Component({
  selector: 'gadia-incident-lines',
  imports: [AeBadge, AeButton, AeLine, AeLines, AeLineText, RouterLink],
  template: `
    <ul aeLines layout="roomy" [attr.aria-label]="label()">
      @for (one of incidents(); track one.id) {
        <li aeLine>
          <div aeLineText>
            <p class="ae-body ae-strong">{{ one.kind.name }}</p>
            <p class="ae-small ae-muted">
              {{ placeOf(one) }}. Signalé par {{ nameOf(one.author) }}.
            </p>
            @if (one.people.length) {
              <p class="ae-small">{{ peopleOf(one) }}</p>
            }
            <p class="ae-small line-clamp-3 whitespace-pre-line break-words">
              {{ one.facts }}
            </p>
            @if (one.answer) {
              <p class="ae-small whitespace-pre-line break-words">
                Réponse de la vie scolaire : {{ one.answer }}
              </p>
            }
            <span class="flex flex-wrap gap-2">
              <ae-badge [tone]="one.state === 'open' ? 'warning' : 'success'">{{
                one.state === 'open' ? 'À traiter' : 'Traité'
              }}</ae-badge>
            </span>
          </div>
          @if (!readonly()) {
            <a aeButton [routerLink]="'/suivi/incidents/' + one.id">
              {{ one.state === 'open' ? 'Traiter' : 'Ouvrir'
              }}<span class="ae-sr">
                l’incident : {{ one.kind.name }}, {{ placeOf(one) }}</span
              >
            </a>
          }
        </li>
      }
    </ul>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IncidentLines {
  protected readonly nameOf = nameOf;
  protected readonly placeOf = placeOf;

  readonly label = input.required<string>();
  readonly incidents = input.required<Incident[]>();

  /** Those who only report do not open them */
  readonly readonly = input(false, { transform: booleanAttribute });

  protected peopleOf({ people }: Incident) {
    return people
      .map(
        (one) =>
          `${nameOf(one)}${one.className ? ` (${one.className})` : ''}, ${PART_NAMES[one.part].toLowerCase()}`,
      )
      .join(' ; ');
  }
}
