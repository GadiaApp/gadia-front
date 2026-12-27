import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import {
  AeButton,
  AeCheckbox,
  AeFooter,
  AeModal,
  AeSearchField,
} from '@gadia/aether-ui';

import { counted, formatHours, listed, plain } from '@shared/texts';

import { DraftBook, DraftCourse } from './draft-texts';

/**
 * Gives the lessons of a course to others of the same subject, instead of theirs.
 */
@Component({
  selector: 'gadia-apply-drawer',
  imports: [AeButton, AeCheckbox, AeFooter, AeModal, AeSearchField],
  template: `
    <ae-modal
      placement="side"
      heading="Appliquer à d’autres enseignements"
      [description]="'Les mêmes séances que ' + nameOf(course())"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <div class="flex flex-col gap-4">
        <ae-search-field
          label="Chercher une classe ou un groupe"
          placeholder="Chercher une classe ou un groupe"
          [value]="search()"
          (valueChange)="search.set($event ?? '')"
        />
        @if (found().length > 1) {
          <ae-checkbox
            [label]="'Tout choisir (' + found().length + ')'"
            [value]="isAll()"
            (valueChange)="chooseAll($event)"
          />
        }
        <ul class="flex flex-col gap-1.5" [attr.aria-label]="subject()">
          @for (one of found(); track one.id) {
            <li>
              <ae-checkbox
                [label]="one.name"
                [hint]="one.hint"
                [value]="chosen().has(one.id)"
                (valueChange)="toggle([one.id], $event)"
              />
            </li>
          } @empty {
            <li class="ae-ui ae-muted">
              Aucun autre enseignement de cette matière.
            </li>
          }
        </ul>
      </div>
      <div aeFooter class="flex flex-col gap-3">
        @if (chosen().size) {
          <p role="status" class="ae-ui">{{ consequence() }}</p>
        }
        <div class="flex flex-wrap gap-2">
          <button
            aeButton
            variant="primary"
            [disabled]="!chosen().size"
            [loading]="sending()"
            (click)="applied.emit([...chosen()])"
          >
            Appliquer
          </button>
          <button aeButton variant="quiet" (click)="closed.emit()">
            Annuler
          </button>
        </div>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApplyDrawer {
  readonly book = input.required<DraftBook>();
  readonly course = input.required<DraftCourse>();
  readonly sending = input(false);
  readonly applied = output<string[]>();
  readonly closed = output<void>();

  protected readonly search = signal('');
  protected readonly chosen = signal<ReadonlySet<string>>(new Set());
  protected readonly subject = computed(() => this.course().subject.name);

  private readonly others = computed(() => {
    const { id, subject } = this.course();
    return this.book()
      .board.courses.filter(
        (one) => one.id !== id && one.subject.id === subject.id,
      )
      .map((one) => ({
        id: one.id,
        name: listed(one.groups.map(({ name }) => name)),
        hint: one.weeklyMinutes
          ? `${formatHours(one.weeklyMinutes)} par semaine`
          : 'Durée à donner',
      }))
      .sort((one, other) => one.name.localeCompare(other.name, 'fr'));
  });
  protected readonly found = computed(() => {
    const text = plain(this.search().trim());
    return this.others().filter(({ name }) => plain(name).includes(text));
  });
  protected readonly isAll = computed(() =>
    this.found().every(({ id }) => this.chosen().has(id)),
  );
  protected readonly consequence = computed(() => {
    const count = this.chosen().size;
    return `${counted(count, 'enseignement')} ${count > 1 ? 'vont' : 'va'} changer. ${count > 1 ? 'Leurs' : 'Ses'} séances déjà placées retournent dans « À placer ».`;
  });

  protected nameOf = ({ subject, groups }: DraftCourse) =>
    `${subject.name}, ${listed(groups.map(({ name }) => name))}`;

  protected chooseAll(isIn: boolean) {
    this.toggle(
      this.found().map(({ id }) => id),
      isIn,
    );
  }

  protected toggle(ids: string[], isIn: boolean) {
    const chosen = new Set(this.chosen());
    for (const id of ids)
      if (isIn) chosen.add(id);
      else chosen.delete(id);
    this.chosen.set(chosen);
  }
}
