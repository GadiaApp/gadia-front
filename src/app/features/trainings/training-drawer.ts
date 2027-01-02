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
  AeCheckbox,
  AeField,
  AeFooter,
  AeIconButton,
  AeInlineQuestion,
  AeInput,
  AeLine,
  AeLines,
  AeLineText,
  AeModal,
  AeSkeletonRows,
  injectFocus,
} from '@gadia/aether-ui';
import { Observable, of, switchMap } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { counted } from '@shared/texts';

import { TrainingOffers } from './training-offers';
import {
  describeNew,
  findBelow,
  Level,
  suggestTrainings,
  Training,
  trainingsOf,
} from './training-texts';

/** What the form holds, for a training that exists or for a new one */
interface Draft {
  id: string | null;
  name: string;
  shortName: string;
  hasElectives: boolean;
  nextId: string;
}

/**
 * The trainings of a level: the general one and the technological series in Première, for instance.
 * They say whose pupils choose specialities.
 */
@Component({
  selector: 'gadia-training-drawer',
  imports: [
    AeBanner,
    AeButton,
    AeCheckbox,
    AeField,
    AeFooter,
    AeIconButton,
    AeInlineQuestion,
    AeInput,
    AeLine,
    AeLines,
    AeLineText,
    AeModal,
    AeSkeletonRows,
    TrainingOffers,
  ],
  template: `
    <ae-modal
      placement="side"
      [heading]="'Formations de ' + level().name"
      description="Voie générale, séries technologiques… Sans formation, tous les élèves du niveau sont traités de la même façon."
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <div class="flex flex-col gap-4">
        @if (problem() || change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        @if (trainings()) {
          @if (own().length) {
            <ul aeLines aria-label="Formations">
              @for (one of own(); track one.id) {
                <li aeLine>
                  @if (deletingId() === one.id) {
                    <ae-inline-question
                      class="w-full"
                      [question]="'Supprimer « ' + one.name + ' » ?'"
                      detail="Seule une formation sans classe et sans élève se supprime."
                      [sending]="change.sending()"
                      (kept)="deletingId.set(null)"
                      (confirmed)="remove(one)"
                    />
                  } @else {
                    <span aeLineText>
                      <strong>{{ one.name }}</strong>
                      <span class="ae-small ae-muted">{{ describe(one) }}</span>
                    </span>
                    <button
                      aeIconButton
                      icon="books"
                      [label]="'Matières proposées, ' + one.name"
                      (click)="showOffers(one.id)"
                    ></button>
                    <button
                      aeIconButton
                      icon="pencil-simple"
                      [label]="'Modifier ' + one.name"
                      (click)="edit(one)"
                    ></button>
                    <button
                      aeIconButton
                      icon="trash"
                      [label]="'Supprimer ' + one.name"
                      (click)="ask(one.id)"
                    ></button>
                  }
                </li>
              }
            </ul>
          }
          @if (offering(); as training) {
            <gadia-training-offers
              [training]="training"
              (saved)="read()"
              (closed)="offeringId.set(null)"
            />
          } @else if (draft(); as form) {
            <form
              class="ae-card flex flex-col gap-3"
              novalidate
              (submit)="$event.preventDefault(); save(form)"
            >
              <ae-field label="Nom de la formation">
                <input
                  #name
                  aeInput
                  maxlength="100"
                  autocomplete="off"
                  [value]="form.name"
                  (input)="draft.set({ ...form, name: name.value })"
                />
              </ae-field>
              <ae-field label="Nom court, facultatif" help="Exemple : 1STI2D">
                <input
                  #short
                  aeInput
                  maxlength="20"
                  autocomplete="off"
                  [value]="form.shortName"
                  (input)="draft.set({ ...form, shortName: short.value })"
                />
              </ae-field>
              <ae-checkbox
                label="Les élèves choisissent des spécialités"
                hint="Oui en voie générale. En voie technologique, la série les impose."
                [value]="form.hasElectives"
                (valueChange)="draft.set({ ...form, hasElectives: $event })"
              />
              @if (following().length) {
                <ae-field label="L’année suivante, facultatif">
                  <select
                    #next
                    aeInput
                    (change)="draft.set({ ...form, nextId: next.value })"
                  >
                    <option value="">Pas encore choisi</option>
                    @for (one of following(); track one.id) {
                      <option
                        [value]="one.id"
                        [selected]="one.id === form.nextId"
                      >
                        {{ one.label }}
                      </option>
                    }
                  </select>
                </ae-field>
              }
              <div class="flex justify-end gap-2">
                <button aeButton variant="quiet" (click)="draft.set(null)">
                  Annuler
                </button>
                <button
                  aeButton
                  type="submit"
                  [disabled]="!form.name.trim()"
                  [loading]="change.sending()"
                >
                  Enregistrer la formation
                </button>
              </div>
            </form>
          } @else {
            @if (suggested().length) {
              <section class="flex flex-col gap-2" aria-label="À ajouter">
                <h3 class="ae-ui ae-strong">
                  Ajouter celles de l’établissement
                </h3>
                <div class="flex flex-wrap gap-2">
                  @for (one of suggested(); track one) {
                    <button
                      aeButton
                      size="sm"
                      icon="plus"
                      [disabled]="change.sending()"
                      (click)="add(one)"
                    >
                      {{ one }}
                    </button>
                  }
                </div>
              </section>
            }
            <button
              aeButton
              variant="quiet"
              class="self-start"
              (click)="edit(null)"
            >
              Ajouter une autre formation
            </button>
          }
        } @else if (!problem()) {
          <ae-skeleton-rows [rows]="4" />
        }
      </div>
      <button aeFooter aeButton variant="primary" (click)="closed.emit()">
        Terminer
      </button>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainingDrawer {
  private readonly api = inject(ApiClient);
  private readonly focus = injectFocus();
  protected readonly change = injectChange();

  readonly level = input.required<Level>();

  /** Every level, in their order */
  readonly levels = input.required<Level[]>();
  readonly closed = output<void>();

  protected readonly trainings = signal<Training[] | null>(null);
  protected readonly problem = signal('');
  protected readonly draft = signal<Draft | null>(null);
  protected readonly deletingId = signal<string | null>(null);
  protected readonly offeringId = signal<string | null>(null);
  protected readonly offering = computed(() =>
    this.own().find(({ id }) => id === this.offeringId()),
  );

  protected readonly own = computed(() =>
    trainingsOf(this.trainings() ?? [], this.level().id),
  );
  protected readonly suggested = computed(() =>
    suggestTrainings(this.level(), this.own()),
  );
  protected readonly following = computed(() => {
    const names = new Map(this.levels().map(({ id, name }) => [id, name]));
    return (this.trainings() ?? [])
      .filter(({ levelId }) => levelId !== this.level().id)
      .map(({ id, levelId, name }) => ({
        id,
        label: `${names.get(levelId)}, ${name}`,
      }));
  });

  constructor() {
    this.read();
  }

  protected describe({
    hasElectives,
    isDefault,
    nextId,
    shortName,
    electiveIds,
    optionIds,
  }: Training) {
    const offered = electiveIds.length + optionIds.length;
    const next = this.following().find(({ id }) => id === nextId);
    return [
      shortName ?? '',
      isDefault ? 'Par défaut' : '',
      hasElectives ? 'Spécialités au choix' : 'Sans choix de spécialités',
      offered ? counted(offered, 'matière proposée', 'matières proposées') : '',
      next ? `Ensuite : ${next.label}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  protected showOffers(id: string) {
    this.change.problem.set('');
    this.draft.set(null);
    this.deletingId.set(null);
    this.offeringId.set(id);
    this.focus('gadia-training-offers button');
  }

  protected edit(training: Training | null) {
    this.offeringId.set(null);
    this.change.problem.set('');
    this.deletingId.set(null);
    this.draft.set({
      id: training?.id ?? null,
      name: training?.name ?? '',
      shortName: training?.shortName ?? '',
      hasElectives: training?.hasElectives ?? false,
      nextId: training?.nextId ?? '',
    });
    this.focus('gadia-training-drawer form input');
  }

  protected ask(id: string) {
    this.draft.set(null);
    this.offeringId.set(null);
    this.deletingId.set(id);
    this.focus('ae-inline-question');
  }

  protected add(name: string) {
    const [level, levels] = [this.level(), this.levels()];
    const trainings = this.trainings() ?? [];
    const below = findBelow(name, level, levels, trainings);
    const call = this.api
      .call('trainings.create', {
        params: { id: level.id },
        body: describeNew(name, level, levels, trainings),
      })
      .pipe(
        switchMap(({ id }) =>
          below
            ? this.api.call('trainings.update', {
                params: { id: below.id },
                body: { nextId: id },
              })
            : of(null),
        ),
      );
    this.send(call);
  }

  protected save({ id, name, shortName, hasElectives, nextId }: Draft) {
    if (!name.trim()) return;
    const body = {
      name: name.trim(),
      shortName: shortName.trim() || null,
      hasElectives,
      nextId: nextId || null,
    };
    this.send(
      id
        ? this.api.call('trainings.update', { params: { id }, body })
        : this.api.call('trainings.create', {
            params: { id: this.level().id },
            body,
          }),
    );
  }

  protected remove({ id }: Training) {
    this.send(this.api.call('trainings.remove', { params: { id } }));
  }

  private send(call: Observable<unknown>) {
    this.change.send(
      call,
      () => this.read(),
      (failure) => {
        this.read();
        return describeFailure(failure);
      },
    );
  }

  protected read() {
    this.api.call('trainings.index').subscribe({
      next: (trainings) => {
        this.problem.set('');
        this.draft.set(null);
        this.deletingId.set(null);
        this.offeringId.set(null);
        this.trainings.set(trainings);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }
}
