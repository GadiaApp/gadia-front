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
  AeCheckbox,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';
import { today, yearAfter } from '@shared/dates';

import type { History } from './absence-texts';

export type Exemption = History['exemptions'][number];

/**
 * Notes that a pupil does not take part in a subject for some time, or changes it. No reason is
 * asked: it is about health most of the time, and nobody needs it to call a lesson.
 */
@Component({
  selector: 'gadia-exemption-drawer',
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
      [heading]="exemption() ? 'Modifier la dispense' : 'Ajouter une dispense'"
      description="Ses professeurs la voient dans l’appel. N’écrivez aucun motif : personne n’en a besoin."
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="exemption"
        class="flex flex-col gap-5"
        (submit)="$event.preventDefault(); save()"
      >
        @if (change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        @if (exemption(); as known) {
          <p class="ae-body">
            Matière : <strong>{{ known.subject.name }}</strong>
          </p>
        } @else {
          <ae-field label="Matière">
            <select
              #subject
              aeInput
              required
              (change)="subjectId.set(subject.value)"
            >
              <option value="">Choisir une matière</option>
              @for (one of subjects(); track one.id) {
                <option [value]="one.id" [selected]="one.id === subjectId()">
                  {{ one.name }}
                </option>
              }
            </select>
          </ae-field>
        }
        <div class="grid gap-4 sm:grid-cols-2">
          <ae-field label="Du">
            <input
              #from
              aeInput
              required
              type="date"
              [value]="startsOn()"
              (input)="startsOn.set(from.value)"
            />
          </ae-field>
          <ae-field label="Au, inclus">
            <input
              #until
              aeInput
              required
              type="date"
              [min]="startsOn()"
              [max]="latest()"
              [value]="endsOn()"
              (input)="endsOn.set(until.value)"
            />
          </ae-field>
        </div>
        <ae-checkbox
          label="Vient quand même en cours"
          hint="Sinon, ces cours ne comptent plus dans ses absences, même ceux qui sont passés."
          [(value)]="mustAttend"
        />
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          type="submit"
          form="exemption"
          variant="primary"
          [disabled]="!isReady()"
          [loading]="change.sending()"
        >
          Enregistrer
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExemptionDrawer {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();

  readonly pupilId = input.required<string>();
  readonly subjects = input.required<History['subjects']>();

  /** The one to change. Missing for a new one. */
  readonly exemption = input<Exemption>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly subjectId = linkedSignal(
    () => this.exemption()?.subject.id ?? '',
  );
  protected readonly startsOn = linkedSignal(
    () => this.exemption()?.startsOn ?? today(),
  );
  protected readonly endsOn = linkedSignal(
    () => this.exemption()?.endsOn ?? '',
  );
  protected readonly mustAttend = linkedSignal(
    () => this.exemption()?.mustAttend ?? false,
  );
  protected readonly latest = computed(() => yearAfter(this.startsOn()));
  protected readonly isReady = computed(
    () =>
      this.subjectId() !== '' &&
      this.startsOn() !== '' &&
      this.startsOn() <= this.endsOn() &&
      this.endsOn() <= this.latest(),
  );

  protected save() {
    if (!this.isReady()) return;
    const period = {
      startsOn: this.startsOn(),
      endsOn: this.endsOn(),
      mustAttend: this.mustAttend(),
    };
    const known = this.exemption();
    if (known) {
      const sent = { params: { id: known.id }, body: period };
      this.change.send(
        this.api.call('pupil_follow_up.change_exemption', sent),
        () => this.done.emit('Dispense modifiée.'),
      );
    } else {
      const body = {
        pupilId: this.pupilId(),
        subjectId: this.subjectId(),
        ...period,
      };
      this.change.send(this.api.call('pupil_follow_up.exempt', { body }), () =>
        this.done.emit('Dispense ajoutée.'),
      );
    }
  }
}
