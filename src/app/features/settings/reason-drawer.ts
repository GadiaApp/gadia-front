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
  AeCheckbox,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
} from '@gadia/aether-ui';

import { ApiClient, Response } from '@core/api-client';
import { injectChange } from '@shared/change';

type Reason = Response<'absence_reasons.index'>['reasons'][number];

/**
 * Creates a reason that the school can give to an absence, or changes it. The absences that
 * already have it follow the change.
 */
@Component({
  selector: 'gadia-reason-drawer',
  imports: [
    AeBanner,
    AeButton,
    AeCheckbox,
    AeField,
    AeFooter,
    AeInput,
    AeModal,
  ],
  template: `
    <ae-modal
      width="460px"
      placement="side"
      [heading]="reason() ? 'Modifier un motif' : 'Ajouter un motif'"
      [description]="
        reason()
          ? 'Les absences qui ont déjà ce motif suivent le changement.'
          : undefined
      "
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="reason"
        class="flex flex-col gap-5"
        (submit)="$event.preventDefault(); save()"
      >
        @if (change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <ae-field label="Nom du motif">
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
        <ae-checkbox
          label="Motif valable"
          hint="L’établissement l’accepte comme une bonne raison."
          [(value)]="isValid"
        />
        <ae-checkbox
          label="Compte dans les absences de l’élève"
          hint="Décochez-la pour une sortie scolaire ou un stage, par exemple."
          [(value)]="isCounted"
        />
        <ae-checkbox
          label="Concerne la santé"
          hint="Ce motif n’est jamais montré en dehors de la vie scolaire et de la direction."
          [(value)]="isHealth"
        />
        <ae-checkbox
          label="Proposé aux familles"
          hint="Elles pourront le choisir pour expliquer une absence."
          [(value)]="isShownToFamily"
        />
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          type="submit"
          form="reason"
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
export class ReasonDrawer {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();

  /** The one to change. Missing for a new one. */
  readonly reason = input<Reason>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly name = linkedSignal(() => this.reason()?.name ?? '');
  protected readonly isValid = linkedSignal(
    () => this.reason()?.isValid ?? true,
  );
  protected readonly isCounted = linkedSignal(
    () => this.reason()?.isCounted ?? true,
  );
  protected readonly isHealth = linkedSignal(
    () => this.reason()?.isHealth ?? false,
  );
  protected readonly isShownToFamily = linkedSignal(
    () => this.reason()?.isShownToFamily ?? true,
  );

  protected save() {
    const body = {
      name: this.name().trim(),
      isValid: this.isValid(),
      isCounted: this.isCounted(),
      isHealth: this.isHealth(),
      isShownToFamily: this.isShownToFamily(),
    };
    const reason = this.reason();
    if (reason) {
      const params = { id: reason.id };
      this.change.send(
        this.api.call('absence_reasons.update', { params, body }),
        () => this.done.emit('Motif enregistré.'),
      );
      return;
    }
    this.change.send(this.api.call('absence_reasons.create', { body }), () =>
      this.done.emit('Motif ajouté.'),
    );
  }
}
