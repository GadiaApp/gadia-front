import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
  AeRadioGroup,
  ChoiceOption,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';

type Kind = 'hall' | 'door';

const KINDS: ChoiceOption<Kind>[] = [
  { value: 'hall', label: 'Un hall ou un étage', hint: 'Lu de loin' },
  { value: 'door', label: 'Une porte de salle', hint: 'Les cours d’une salle' },
];
const CODE_LENGTH = 8;

/**
 * Links a display with the code that it shows.
 */
@Component({
  selector: 'gadia-link-form',
  imports: [
    AeBanner,
    AeButton,
    AeField,
    AeFooter,
    AeInput,
    AeModal,
    AeRadioGroup,
  ],
  template: `
    <ae-modal
      heading="Relier un écran"
      description="Ouvrez l’adresse de Gadia suivie de « /ecran » sur l’écran : il affiche un code de 8 signes."
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="link"
        class="flex flex-col gap-4"
        novalidate
        (submit)="$event.preventDefault(); link()"
      >
        @if (change.problem()) {
          <ae-banner tone="danger">{{ change.problem() }}</ae-banner>
        }
        <ae-field label="Code affiché sur l’écran">
          <input
            #codeField
            aeInput
            class="max-w-[12rem] uppercase"
            maxlength="12"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            [value]="code()"
            (input)="code.set(codeField.value)"
          />
        </ae-field>
        <ae-radio-group
          layout="cards"
          label="Où est cet écran ?"
          [options]="kinds"
          [value]="kind()"
          (valueChange)="kind.set($event ?? 'hall')"
        />
        @if (kind() === 'door') {
          <ae-field label="Salle">
            <select #roomField aeInput (change)="roomId.set(roomField.value)">
              <option value="">Choisir une salle</option>
              @for (room of rooms(); track room.id) {
                <option [value]="room.id" [selected]="room.id === roomId()">
                  {{ room.name }}
                </option>
              }
            </select>
          </ae-field>
        }
        <ae-field label="Nom de l’écran" help="Exemple : Hall d’entrée">
          <input
            #nameField
            aeInput
            maxlength="100"
            autocomplete="off"
            [value]="name()"
            (input)="name.set(nameField.value)"
          />
        </ae-field>
        <ae-field
          label="Lieu, facultatif"
          help="Écrit en haut de l’écran. Exemple : Bâtiment B, 2e étage"
        >
          <input
            #placeField
            aeInput
            maxlength="100"
            autocomplete="off"
            [value]="place()"
            (input)="place.set(placeField.value)"
          />
        </ae-field>
      </form>
      <ng-container aeFooter>
        @if (missing(); as reason) {
          <p class="ae-small ae-muted flex-1 self-center">{{ reason }}</p>
        }
        <button aeButton (click)="closed.emit()">Annuler</button>
        <button
          aeButton
          variant="primary"
          type="submit"
          form="link"
          [disabled]="!!missing()"
          [loading]="change.sending()"
        >
          Relier cet écran
        </button>
      </ng-container>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkForm {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();

  /** Gives the identifier of the new display */
  readonly linked = output<string>();
  readonly closed = output<void>();

  protected readonly kinds = KINDS;
  protected readonly code = signal('');
  protected readonly name = signal('');
  protected readonly place = signal('');
  protected readonly kind = signal<Kind>('hall');
  protected readonly roomId = signal('');
  protected readonly rooms = signal<Response<'rooms.index'>>([]);

  protected readonly missing = computed(() => {
    if (this.code().replace(/[^a-z0-9]/gi, '').length !== CODE_LENGTH)
      return 'Recopiez les 8 signes du code.';
    if (this.kind() === 'door' && !this.roomId()) return 'Choisissez la salle.';
    return this.name().trim() ? '' : 'Donnez un nom à l’écran.';
  });

  constructor() {
    this.api.call('rooms.index').subscribe({
      next: (rooms) => this.rooms.set(rooms.filter(({ isActive }) => isActive)),
      error: (failure: ApiFailure) =>
        this.change.problem.set(describeFailure(failure)),
    });
  }

  protected link() {
    if (this.missing()) return;
    const kind = this.kind();
    const body = {
      code: this.code(),
      name: this.name().trim(),
      place: this.place().trim() || null,
      kind,
      roomId: kind === 'door' ? this.roomId() : null,
    };
    this.change.send(this.api.call('displays.link', { body }), ({ id }) =>
      this.linked.emit(id),
    );
  }
}
