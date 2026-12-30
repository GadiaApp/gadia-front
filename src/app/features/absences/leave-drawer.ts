import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeFooter,
  AeModal,
  AeRadioGroup,
  ChoiceOption,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';
import {
  LeavePermission,
  LeaveRule,
  PERMISSIONS,
  Regime,
  REGIMES,
} from '@shared/leave-texts';
import { nameOf } from '@shared/person-name';
import { counted } from '@shared/texts';

const optionsOf = <Value extends string>(names: Record<Value, string>) =>
  (Object.entries(names) as [Value, string][]).map(
    ([value, label]): ChoiceOption<Value> => ({ value, label }),
  );

/**
 * Writes what the guardians have signed: for one pupil, or the same thing for several. What is
 * left empty does not change.
 */
@Component({
  selector: 'gadia-leave-drawer',
  imports: [AeBanner, AeButton, AeFooter, AeModal, AeRadioGroup],
  template: `
    <ae-modal
      width="460px"
      placement="side"
      heading="Régime et sorties"
      [description]="description()"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="leave"
        class="flex flex-col gap-6"
        (submit)="$event.preventDefault(); save()"
      >
        @if (change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <div class="flex flex-col gap-2">
          <p class="ae-label" aria-hidden="true">Régime</p>
          <ae-radio-group
            label="Régime"
            [options]="regimes"
            [(value)]="regime"
          />
        </div>
        <div class="flex flex-col gap-2">
          <p class="ae-label" aria-hidden="true">Autorisation de sortie</p>
          <ae-radio-group
            label="Autorisation de sortie"
            [options]="permissions"
            [(value)]="permission"
          />
        </div>
        <p class="ae-small ae-muted">
          Notez ce que le responsable a signé. Le changement vaut dès
          aujourd’hui.
          @if (pupils().length > 1) {
            Ce que vous ne choisissez pas reste comme avant pour chaque élève.
          }
        </p>
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          type="submit"
          form="leave"
          variant="primary"
          [disabled]="!regime() && !permission()"
          [loading]="change.sending()"
        >
          Enregistrer
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LeaveDrawer {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();
  protected readonly regimes = optionsOf(REGIMES);
  protected readonly permissions = optionsOf(PERMISSIONS);

  readonly pupils =
    input.required<{ id: string; firstName: string; lastName: string }[]>();

  /** What is already written, for one pupil */
  readonly rule = input<LeaveRule>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly regime = linkedSignal<Regime | null>(
    () => this.rule()?.regime ?? null,
  );
  protected readonly permission = linkedSignal<LeavePermission | null>(
    () => this.rule()?.permission ?? null,
  );
  protected readonly description = computed(() => {
    const pupils = this.pupils();
    return pupils.length === 1
      ? nameOf(pupils[0])
      : counted(pupils.length, 'élève');
  });

  protected save() {
    const [regime, permission] = [this.regime(), this.permission()];
    const body = {
      pupilIds: this.pupils().map(({ id }) => id),
      ...(regime && { regime }),
      ...(permission && { permission }),
    };
    this.change.send(this.api.call('study.change_rules', { body }), () =>
      this.done.emit('Régime et sorties enregistrés.'),
    );
  }
}
