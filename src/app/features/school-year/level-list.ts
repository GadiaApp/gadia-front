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
  AeIconButton,
  AeInlineQuestion,
  AeInput,
  AeSortableList,
  injectFocus,
  isWideScreen,
  SortableItem,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { TrainingDrawer } from '@features/trainings/training-drawer';
import { suggestShortName } from '@features/trainings/training-texts';
import { injectChange } from '@shared/change';

import { Level } from './calendar';

/** Stands for the level that is being added */
const NEW = 'new';

/**
 * The levels of the school, in the order that every list follows.
 */
@Component({
  selector: 'gadia-level-list',
  imports: [
    AeBanner,
    AeButton,
    AeIconButton,
    AeInlineQuestion,
    AeInput,
    AeSortableList,
    TrainingDrawer,
  ],
  template: `
    <div class="flex min-h-[44px] items-center justify-between gap-3">
      <div class="flex flex-col">
        <h2 class="ae-heading">Niveaux</h2>
        <p class="ae-small ae-muted">
          Les listes de Gadia suivent cet ordre. Le nom court, comme 1RE,
          commence les noms des groupes.
        </p>
      </div>
      @if (canChange() && renamingId() !== added) {
        <button
          aeButton
          icon="plus"
          class="flex-none"
          [size]="isWide() ? 'sm' : 'md'"
          (click)="rename(null)"
        >
          Ajouter un niveau
        </button>
      }
    </div>
    @if (change.problem()) {
      <ae-banner tone="danger">{{ change.problem() }}</ae-banner>
    }
    @if (ordered().length) {
      <ae-sortable-list
        label="Niveaux"
        [items]="ordered()"
        [disabled]="!canChange() || isWriting()"
        (sorted)="sort($event)"
      >
        <ng-template let-level>
          @if (deletingId() === level.id) {
            <ae-inline-question
              class="-my-1 -mr-2 -ml-4"
              question="Supprimer « {{ level.label }} » ?"
              detail="Seul un niveau sans classe, sans groupe et sans découpage se supprime."
              [sending]="change.sending()"
              (kept)="deletingId.set(null)"
              (confirmed)="remove(level)"
            />
          } @else if (renamingId() === level.id) {
            <form
              class="flex items-center gap-2"
              novalidate
              (submit)="$event.preventDefault(); save(level)"
            >
              <input
                #renamed
                aeInput
                class="min-w-0 flex-1"
                maxlength="100"
                autocomplete="off"
                aria-label="Nom du niveau"
                [value]="name()"
                (input)="name.set(renamed.value)"
                (keydown.escape)="renamingId.set(null)"
              />
              <input
                #renamedShort
                aeInput
                class="w-[88px] flex-none"
                maxlength="20"
                autocomplete="off"
                aria-label="Nom court du niveau"
                placeholder="1RE"
                [value]="shortName()"
                (input)="shortName.set(renamedShort.value)"
                (keydown.escape)="renamingId.set(null)"
              />
              <button
                aeIconButton
                icon="trash"
                [label]="'Supprimer ' + level.label"
                (click)="ask(level.id)"
              ></button>
              <button
                aeButton
                type="submit"
                [size]="isWide() ? 'sm' : 'md'"
                [loading]="change.sending()"
              >
                Enregistrer
              </button>
            </form>
          } @else {
            <div class="flex items-center gap-1">
              <span class="ae-ui ae-strong flex-1"
                >{{ level.label }}
                @if (shortNames().get(level.id); as short) {
                  <span class="ae-small ae-muted font-normal">{{ short }}</span>
                }
              </span>
              @if (canChange()) {
                <button
                  aeButton
                  variant="quiet"
                  size="sm"
                  [attr.aria-label]="'Formations de ' + level.label"
                  (click)="trainingLevelId.set(level.id)"
                >
                  Formations
                </button>
                <button
                  aeIconButton
                  icon="pencil-simple"
                  [label]="'Renommer ' + level.label"
                  (click)="rename(level)"
                ></button>
              }
            </div>
          }
        </ng-template>
      </ae-sortable-list>
    } @else if (renamingId() !== added) {
      <p class="ae-card ae-ui ae-muted">
        Aucun niveau. Ajoutez par exemple Seconde, Première et Terminale.
      </p>
    }
    @if (renamingId() === added) {
      <form
        class="ae-card ae-card--tight"
        novalidate
        (submit)="$event.preventDefault(); save(null)"
      >
        <input
          #created
          aeInput
          class="min-w-0 flex-1"
          maxlength="100"
          autocomplete="off"
          aria-label="Nom du niveau"
          [value]="name()"
          (input)="name.set(created.value)"
        />
        <input
          #createdShort
          aeInput
          class="w-[88px] flex-none"
          maxlength="20"
          autocomplete="off"
          aria-label="Nom court du niveau"
          placeholder="1RE"
          [value]="shortName()"
          (input)="shortName.set(createdShort.value)"
        />
        <button
          aeButton
          variant="quiet"
          [size]="isWide() ? 'sm' : 'md'"
          (click)="renamingId.set(null)"
        >
          Annuler
        </button>
        <button
          aeButton
          type="submit"
          [size]="isWide() ? 'sm' : 'md'"
          [loading]="change.sending()"
        >
          Enregistrer
        </button>
      </form>
    }
    @if (trainingLevel(); as level) {
      <gadia-training-drawer
        [level]="level"
        [levels]="levels()"
        (closed)="trainingLevelId.set(null)"
      />
    }
  `,
  host: { class: 'flex flex-col gap-2.5' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LevelList {
  private readonly api = inject(ApiClient);
  private readonly focus = injectFocus();
  protected readonly change = injectChange();
  protected readonly isWide = isWideScreen();
  protected readonly added = NEW;

  readonly levels = input.required<Level[]>();
  readonly canChange = input(false);

  /** Gives what to tell the person, or nothing when the page already shows it */
  readonly saved = output<string>();

  /** Follows a move before the API answers */
  protected readonly ordered = linkedSignal<SortableItem[]>(() =>
    this.levels().map(({ id, name }) => ({ id, label: name })),
  );
  protected readonly renamingId = signal<string | null>(null);
  protected readonly deletingId = signal<string | null>(null);
  protected readonly name = signal('');

  /** Follows the name of a usual level until somebody types another one */
  protected readonly shortName = linkedSignal<string, string>({
    source: () => this.name(),
    computation: (name, before) => {
      const last = before ? suggestShortName(before.source) : '';
      const isTyped = !!before?.value && before.value !== last;
      return isTyped ? before.value : suggestShortName(name);
    },
  });
  protected readonly shortNames = computed(
    () => new Map(this.levels().map((one) => [one.id, one.shortName])),
  );
  protected readonly trainingLevelId = signal<string | null>(null);
  protected readonly trainingLevel = computed(() =>
    this.levels().find(({ id }) => id === this.trainingLevelId()),
  );

  /** A line that holds a form or a question cannot be dragged */
  protected readonly isWriting = computed(
    () => this.renamingId() !== null || this.deletingId() !== null,
  );

  protected rename(level: SortableItem | null) {
    this.change.problem.set('');
    this.deletingId.set(null);
    const name = level?.label ?? '';
    this.name.set(name);
    this.shortName.set(
      (level && this.shortNames().get(level.id)) || suggestShortName(name),
    );
    this.renamingId.set(level?.id ?? NEW);
    this.focus('form input');
  }

  protected ask(id: string) {
    this.renamingId.set(null);
    this.deletingId.set(id);
    this.focus('ae-inline-question');
  }

  protected save(level: SortableItem | null) {
    const name = this.name().trim();
    if (!name) return this.change.problem.set('Donnez un nom.');
    const shortName = this.shortName().trim() || null;
    const known = level && (this.shortNames().get(level.id) ?? null);
    if (name === level?.label && shortName === known)
      return this.renamingId.set(null);
    const call = level
      ? this.api.call('levels.update', {
          params: { id: level.id },
          body: { name, shortName },
        })
      : this.api.call('levels.create', { body: { name, shortName } });
    this.change.send<unknown>(call, () => {
      this.renamingId.set(null);
      this.saved.emit(
        level ? `Niveau ${name} enregistré.` : `Niveau ${name} ajouté.`,
      );
    });
  }

  protected remove({ id, label }: SortableItem) {
    this.change.send(this.api.call('levels.remove', { params: { id } }), () => {
      this.deletingId.set(null);
      this.saved.emit(`Niveau ${label} supprimé.`);
    });
  }

  /** One order at a time: a move made while another is being saved is undone */
  protected sort(levels: SortableItem[]) {
    const before = [...this.ordered()];
    if (this.change.sending()) return this.ordered.set(before);
    this.ordered.set(levels);
    const ids = levels.map(({ id }) => id);
    this.change.send(
      this.api.call('levels.sort', { body: { ids } }),
      () => this.saved.emit(''),
      (failure) => {
        this.ordered.set(before);
        return describeFailure(failure);
      },
    );
  }
}
