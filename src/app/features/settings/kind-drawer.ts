import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';

import type { Kind } from '../record/record-texts';

/** Names a kind of incident */
@Component({
  selector: 'gadia-kind-drawer',
  imports: [AeBanner, AeButton, AeField, AeFooter, AeInput, AeModal],
  template: `
    <ae-modal
      width="440px"
      placement="side"
      [heading]="
        kind() ? 'Renommer un type d’incident' : 'Ajouter un type d’incident'
      "
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="kind"
        class="flex flex-col gap-5"
        (submit)="$event.preventDefault(); save()"
      >
        @if (change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <ae-field label="Nom du type">
          <input
            #typed
            aeInput
            required
            autocomplete="off"
            maxlength="100"
            [value]="name()"
            (input)="name.set(typed.value)"
          />
        </ae-field>
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          type="submit"
          form="kind"
          variant="primary"
          [disabled]="!name().trim()"
          [loading]="change.sending()"
        >
          Enregistrer
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KindDrawer {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();

  /** The one to rename. Missing for a new one. */
  readonly kind = input<Kind>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly name = linkedSignal(() => this.kind()?.name ?? '');

  protected save() {
    const [name, kind] = [this.name().trim(), this.kind()];
    if (!name) return;
    if (kind) {
      const sent = { params: { id: kind.id }, body: { name } };
      this.change.send(this.api.call('incidents.change_kind', sent), () =>
        this.done.emit('Type renommé.'),
      );
    } else
      this.change.send(
        this.api.call('incidents.create_kind', { body: { name } }),
        () => this.done.emit('Type ajouté.'),
      );
  }
}
