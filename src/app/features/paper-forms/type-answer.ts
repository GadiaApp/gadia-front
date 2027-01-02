import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeFooter,
  AeModal,
  AeToggleTiles,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';
import { listedName } from '@shared/person-name';

import {
  describeCount,
  describeFormFailure,
  isWholeAnswer,
  PaperForm,
  ServedPupil,
} from './form-texts';

/**
 * The answer of a pupil whose sheet never came back, typed by a person.
 */
@Component({
  selector: 'gadia-type-answer',
  imports: [AeBanner, AeButton, AeFooter, AeModal, AeToggleTiles],
  template: `
    <ae-modal
      heading="Saisir la réponse"
      [description]="who()"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <div class="flex flex-col gap-4">
        @if (change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <div class="flex items-baseline justify-between gap-3">
          <span class="ae-ui ae-strong">{{ form().question }}</span>
          <span class="ae-small ae-muted flex-none" role="status"
            >{{ subjectIds().length }} sur {{ form().count }}</span
          >
        </div>
        <ae-toggle-tiles
          label="Sa réponse"
          [tiles]="tiles()"
          [most]="form().count"
          [(value)]="subjectIds"
        />
        @if (!isWhole()) {
          <p class="ae-ui ae-muted">{{ describeCount(form()) }}</p>
        }
        <p class="ae-small ae-muted">
          Votre nom et la date seront gardés avec cette réponse. Si la feuille
          revient avec une autre réponse, Gadia vous montrera les deux.
        </p>
      </div>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Annuler</button>
        <button
          aeButton
          variant="primary"
          [disabled]="!isWhole()"
          [loading]="change.sending()"
          (click)="save()"
        >
          Enregistrer
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TypeAnswer {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();

  readonly form = input.required<PaperForm>();
  readonly pupil = input.required<ServedPupil>();
  readonly done = output<void>();
  readonly closed = output<void>();

  /** Somebody else settled this sheet: what is shown is too old to be saved */
  readonly outdated = output<void>();

  protected readonly describeCount = describeCount;
  protected readonly subjectIds = signal<string[]>([]);
  protected readonly isWhole = computed(() =>
    isWholeAnswer(this.subjectIds(), this.form()),
  );
  protected readonly who = computed(() =>
    [listedName(this.pupil()), this.pupil().class?.name]
      .filter(Boolean)
      .join(', '),
  );
  protected readonly tiles = computed(() =>
    this.form().options.map(({ id, label }) => ({ value: id, label })),
  );

  protected save() {
    const { id, version } = this.pupil().sheet;
    const call = this.api.call('form_scans.decide', {
      params: { id },
      body: { version, subjectIds: this.subjectIds() },
    });
    this.change.send(
      call,
      () => this.done.emit(),
      (failure) => {
        if (failure.code === 'E_CHANGED_MEANWHILE') this.outdated.emit();
        return describeFormFailure(failure);
      },
    );
  }
}
