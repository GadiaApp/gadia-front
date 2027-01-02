import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeInput,
  AeSkeletonRows,
  AeToggleTiles,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';

import { Training } from './training-texts';

type Subject = Response<'subjects.index'>[number];

const french = new Intl.Collator('fr', { numeric: true });

/**
 * The specialities and the options that the pupils of a training can choose. Without any, they
 * choose among those of the whole school.
 */
@Component({
  selector: 'gadia-training-offers',
  imports: [AeBanner, AeButton, AeInput, AeSkeletonRows, AeToggleTiles],
  template: `
    <h3 class="ae-ui ae-strong">
      Ce que propose la formation {{ training().name }}
    </h3>
    <p class="ae-ui ae-muted">
      Ne cochez rien si elle propose les mêmes matières que tout
      l’établissement.
    </p>
    @if (problem() || change.problem(); as text) {
      <ae-banner tone="danger">{{ text }}</ae-banner>
    }
    @if (subjects()) {
      @if (training().hasElectives) {
        <ae-toggle-tiles
          label="Spécialités proposées"
          [tiles]="electiveTiles()"
          [(value)]="electiveIds"
        />
        @if (!electiveTiles().length) {
          <p class="ae-ui ae-muted">
            Cochez d’abord les spécialités de l’établissement dans « Matières ».
          </p>
        }
      }
      <ae-toggle-tiles
        label="Options et langues proposées"
        [tiles]="optionTiles()"
        [(value)]="optionIds"
      />
      <select
        #other
        aeInput
        aria-label="Ajouter une option ou une langue"
        (change)="add(other)"
      >
        <option value="">Ajouter une option ou une langue…</option>
        @for (one of others(); track one.id) {
          <option [value]="one.id">{{ one.name }}</option>
        }
      </select>
      <div class="flex justify-end gap-2">
        <button aeButton variant="quiet" (click)="closed.emit()">
          Annuler
        </button>
        <button aeButton [loading]="change.sending()" (click)="save()">
          Enregistrer les matières
        </button>
      </div>
    } @else if (!problem()) {
      <ae-skeleton-rows [rows]="3" />
    }
  `,
  host: { class: 'ae-card flex flex-col gap-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainingOffers {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();

  readonly training = input.required<Training>();
  readonly saved = output<void>();
  readonly closed = output<void>();

  protected readonly problem = signal('');
  protected readonly subjects = signal<Subject[] | null>(null);
  protected readonly electiveIds = linkedSignal(
    () => this.training().electiveIds,
  );
  protected readonly optionIds = linkedSignal(() => this.training().optionIds);

  /** An option stays as a tile once it is unticked, to take it back */
  private readonly seenIds = linkedSignal(() => this.training().optionIds);

  /** What can be chosen: a part comes with its whole */
  private readonly usable = computed(() =>
    (this.subjects() ?? [])
      .filter(
        ({ id, isActive, isGeneric, wholeId }) =>
          isActive && !isGeneric && (!wholeId || wholeId === id),
      )
      .sort((a, b) => french.compare(a.name, b.name)),
  );
  protected readonly electiveTiles = computed(() =>
    this.usable()
      .filter(({ isElective }) => isElective)
      .map(({ id, shortName }) => ({ value: id, label: shortName })),
  );
  protected readonly optionTiles = computed(() => {
    const seen = new Set(this.seenIds());
    return this.usable()
      .filter(({ id }) => seen.has(id))
      .map(({ id, shortName }) => ({ value: id, label: shortName }));
  });
  protected readonly others = computed(() => {
    const seen = new Set(this.seenIds());
    return this.usable().filter(
      ({ id, isElective }) => !isElective && !seen.has(id),
    );
  });

  constructor() {
    this.api.call('subjects.index').subscribe({
      next: (subjects) => this.subjects.set(subjects),
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected add(select: HTMLSelectElement) {
    const id = select.value;
    select.value = '';
    if (!id) return;
    this.seenIds.update((ids) => [...ids, id]);
    this.optionIds.update((ids) => [...ids, id]);
  }

  protected save() {
    const body = {
      electiveIds: this.training().hasElectives ? this.electiveIds() : [],
      optionIds: this.optionIds(),
    };
    const call = this.api.call('trainings.set_offers', {
      params: { id: this.training().id },
      body,
    });
    this.change.send(call, () => this.saved.emit());
  }
}
