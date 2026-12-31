import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import {
  AeButton,
  AeField,
  AeFooter,
  AeModal,
  AeRadioGroup,
  ChoiceOption,
} from '@gadia/aether-ui';

import { SPACE_NAMES } from '@shared/roles';
import { counted } from '@shared/texts';

import { countPeople, onlyOpenedBy, Provider, Space } from './spaces';

export type Instead = { role: Space['role']; isGadiaAllowed: boolean }[];

const ANSWERS: ChoiceOption<boolean>[] = [
  { value: true, label: 'Ouvrir le compte Gadia' },
  { value: false, label: 'Fermer l’espace' },
];

/**
 * Before a provider is switched off: what becomes of the spaces that only it opens. No answer is
 * chosen beforehand.
 */
@Component({
  selector: 'gadia-switch-off',
  imports: [AeButton, AeField, AeFooter, AeModal, AeRadioGroup],
  template: `
    <ae-modal
      [heading]="'Désactiver ' + provider().name + ' ?'"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      @if (alone().length) {
        <p>
          <strong
            >{{
              counted(alone().length, 'espace s’ouvre', 'espaces s’ouvrent')
            }}
            seulement avec {{ provider().name }}.</strong
          >
          Sans lui, plus personne n’y entre. Que voulez-vous faire ?
        </p>
        @for (space of alone(); track space.role) {
          <ae-field
            [label]="
              'Espace ' +
              names[space.role] +
              ', ' +
              countPeople(space.role, space.people)
            "
          >
            <ae-radio-group
              [options]="answers"
              [value]="given().get(space.role) ?? null"
              (valueChange)="answer(space.role, $event)"
            />
          </ae-field>
        }
        <p class="ae-ui ae-muted">
          Avec le compte Gadia, ces personnes devront créer un mot de passe,
          avec un code imprimé.
        </p>
      } @else {
        <p>
          Plus personne n’entrera par {{ provider().name }}. Les comptes reliés
          le restent, pour le cas où vous le réactivez.
        </p>
      }
      <p>
        Les personnes entrées par {{ provider().name }} seront déconnectées. Les
        autres administrateurs et la direction seront prévenus.
      </p>
      <ng-container aeFooter>
        <button aeButton (click)="closed.emit()">
          Garder {{ provider().name }}
        </button>
        <button
          aeButton
          variant="danger"
          [disabled]="!isReady()"
          (click)="confirm()"
        >
          Désactiver
        </button>
      </ng-container>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwitchOff {
  readonly provider = input.required<Provider>();
  readonly spaces = input.required<Space[]>();
  readonly closed = output<void>();
  readonly confirmed = output<Instead>();

  protected readonly answers = ANSWERS;
  protected readonly names = SPACE_NAMES;
  protected readonly counted = counted;
  protected readonly countPeople = countPeople;
  protected readonly given = signal<ReadonlyMap<Space['role'], boolean>>(
    new Map(),
  );
  protected readonly alone = computed(() =>
    onlyOpenedBy(this.provider(), this.spaces()),
  );
  protected readonly isReady = computed(() =>
    this.alone().every(({ role }) => this.given().has(role)),
  );

  protected answer(role: Space['role'], isGadiaAllowed: boolean | null) {
    if (isGadiaAllowed === null) return;
    this.given.update((given) => new Map(given).set(role, isGadiaAllowed));
  }

  protected confirm() {
    this.confirmed.emit(
      this.alone().map(({ role }) => ({
        role,
        isGadiaAllowed: this.given().get(role)!,
      })),
    );
  }
}
