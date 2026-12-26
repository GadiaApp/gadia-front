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
  SortableItem,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { injectFocus } from '@shared/focus';
import { isWideScreen } from '@shared/wide-screen';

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
  ],
  template: `
    <div class="flex min-h-[44px] items-center justify-between gap-3">
      <div class="flex flex-col">
        <h2 class="ae-heading">Niveaux</h2>
        <p class="ae-small ae-muted">Les listes de Gadia suivent cet ordre.</p>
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
              <span class="ae-ui ae-strong flex-1">{{ level.label }}</span>
              @if (canChange()) {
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
        class="ae-card gadia-tight-card"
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

  /** A line that holds a form or a question cannot be dragged */
  protected readonly isWriting = computed(
    () => this.renamingId() !== null || this.deletingId() !== null,
  );

  protected rename(level: SortableItem | null) {
    this.change.problem.set('');
    this.deletingId.set(null);
    this.name.set(level?.label ?? '');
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
    if (name === level?.label) return this.renamingId.set(null);
    const call = level
      ? this.api.call('levels.update', {
          params: { id: level.id },
          body: { name },
        })
      : this.api.call('levels.create', { body: { name } });
    this.change.send<unknown>(call, () => {
      this.renamingId.set(null);
      this.saved.emit(
        level ? `Niveau renommé en ${name}.` : `Niveau ${name} ajouté.`,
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
