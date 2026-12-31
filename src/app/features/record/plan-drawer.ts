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
  AeField,
  AeFooter,
  AeInput,
  AeModal,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';
import { today } from '@shared/dates';
import { nameOf } from '@shared/person-name';

import { Plan, PLAN_NAMES } from './plan-texts';
import { PupilChooser } from './pupil-chooser';
import { Pupil } from './record-texts';

/** One adjustment on each line */
export const readAdjustments = (text: string) =>
  text
    .split('\n')
    .map((line) => line.replace(/^\s*[-•]\s*/, '').trim())
    .filter(Boolean);

/**
 * What the teachers of a pupil adapt. They read the adjustments, never the type of the plan.
 */
@Component({
  selector: 'gadia-plan-drawer',
  imports: [
    AeBanner,
    AeButton,
    AeField,
    AeFooter,
    AeInput,
    AeModal,
    PupilChooser,
  ],
  template: `
    <ae-modal
      width="520px"
      placement="side"
      [heading]="
        plan() ? 'Modifier les aménagements' : 'Ajouter des aménagements'
      "
      description="Ses professeurs lisent les aménagements, sans savoir de quel plan il s’agit."
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="plan"
        class="flex flex-col gap-5"
        (submit)="$event.preventDefault(); save()"
      >
        @if (change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <gadia-pupil-chooser [(pupil)]="chosen" [fixed]="!!plan()" />
        <ae-field label="Type de plan">
          <select #kind aeInput (change)="choose(kind.value)">
            @for (one of types; track one.value) {
              <option [value]="one.value" [selected]="one.value === type()">
                {{ one.label }}
              </option>
            }
          </select>
        </ae-field>
        <div class="grid grid-cols-2 gap-3">
          <ae-field label="Du">
            <input
              #first
              aeInput
              required
              type="date"
              [value]="from()"
              (input)="from.set(first.value)"
            />
          </ae-field>
          <ae-field
            label="Au"
            [error]="
              from() && to() && to() < from()
                ? 'Le dernier jour vient après le premier.'
                : undefined
            "
          >
            <input
              #last
              aeInput
              required
              type="date"
              [min]="from()"
              [value]="to()"
              (input)="to.set(last.value)"
            />
          </ae-field>
        </div>
        <ae-field
          label="Accord de la famille reçu le"
          help="Sans cet accord, les professeurs ne voient rien."
        >
          <input
            #agreed
            aeInput
            type="date"
            [max]="todayOn"
            [value]="agreedOn()"
            (input)="agreedOn.set(agreed.value)"
          />
        </ae-field>
        <ae-field
          label="Aménagements, un par ligne"
          help="Dites quoi faire en classe, sans la raison médicale : « un tiers de temps en plus »."
        >
          <textarea
            #list
            aeInput
            required
            rows="6"
            [value]="text()"
            (input)="text.set(list.value)"
          ></textarea>
        </ae-field>
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          type="submit"
          form="plan"
          variant="primary"
          [disabled]="!body()"
          [loading]="change.sending()"
        >
          Enregistrer
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanDrawer {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();
  protected readonly todayOn = today();
  protected readonly types = Object.entries(PLAN_NAMES).map(
    ([value, label]) => ({ value, label }),
  );

  /** The one to change. Missing for a new one. */
  readonly plan = input<Plan>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly chosen = linkedSignal<Pupil | null>(
    () => this.plan()?.pupil ?? null,
  );
  protected readonly type = linkedSignal<Plan['type']>(
    () => this.plan()?.type ?? 'pap',
  );
  protected readonly from = linkedSignal(() => this.plan()?.startsOn ?? '');
  protected readonly to = linkedSignal(() => this.plan()?.endsOn ?? '');
  protected readonly agreedOn = linkedSignal(() => this.plan()?.agreedOn ?? '');
  protected readonly text = linkedSignal(() =>
    (this.plan()?.adjustments ?? []).join('\n'),
  );

  /** Null while something is missing */
  protected readonly body = computed(() => {
    const [startsOn, endsOn] = [this.from(), this.to()];
    const adjustments = readAdjustments(this.text());
    const isRight =
      this.chosen() && startsOn && startsOn <= endsOn && adjustments.length;
    if (!isRight) return null;
    const agreedOn = this.agreedOn() || null;
    return { type: this.type(), startsOn, endsOn, agreedOn, adjustments };
  });

  protected choose(type: string) {
    this.type.set(type as Plan['type']);
  }

  protected save() {
    const [body, pupil, plan] = [this.body(), this.chosen(), this.plan()];
    if (!body || !pupil) return;
    const finish = () =>
      this.done.emit(`Aménagements enregistrés pour ${nameOf(pupil)}.`);
    if (plan) {
      const { id, version } = plan;
      const sent = { params: { id }, body: { ...body, version } };
      this.change.send(this.api.call('support_plans.update', sent), finish);
    } else
      this.change.send(
        this.api.call('support_plans.create', {
          body: { ...body, pupilId: pupil.id },
        }),
        finish,
      );
  }
}
