import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  AeButton,
  AeCheckbox,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
} from '@gadia/aether-ui';

import { formatHours, listed } from '@shared/texts';

import { DraftBook, LessonLink } from './draft-texts';
import { LINKS } from './lesson-plan';

/**
 * Links lessons of a course with others: at the same time, one after the other…
 */
@Component({
  selector: 'gadia-link-drawer',
  imports: [AeButton, AeCheckbox, AeField, AeFooter, AeInput, AeModal],
  template: `
    <ae-modal
      placement="side"
      heading="Ajouter un lien"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <div class="flex flex-col gap-4">
        <ae-field label="Ces séances ont lieu" [help]="kinds[kind()].help">
          <select #how aeInput (change)="chooseKind(how.value)">
            @for (one of kindList; track one[0]) {
              <option [value]="one[0]" [selected]="one[0] === kind()">
                {{ one[1].label }}
              </option>
            }
          </select>
        </ae-field>
        <ae-checkbox
          label="Obligatoire"
          hint="Sinon, c’est seulement un souhait."
          [(value)]="isRequired"
        />
        <ae-field label="Enseignement">
          <select #which aeInput (change)="shownId.set(which.value)">
            @for (one of courses(); track one.id) {
              <option [value]="one.id" [selected]="one.id === shownId()">
                {{ one.name }}
              </option>
            }
          </select>
        </ae-field>
        <fieldset class="flex flex-col gap-1.5">
          <legend class="ae-ui ae-strong">Séances</legend>
          @for (one of lessons(); track one.id) {
            <ae-checkbox
              [label]="one.name"
              [value]="chosen().includes(one.id)"
              (valueChange)="toggle(one.id, $event)"
            />
          } @empty {
            <p class="ae-ui ae-muted">Cet enseignement n’a pas de séance.</p>
          }
        </fieldset>
        @if (chosen().length) {
          <div role="status" class="flex flex-col gap-1">
            <strong class="ae-ui">Séances reliées, dans cet ordre</strong>
            <ol class="ae-ui list-decimal pl-5">
              @for (id of chosen(); track id) {
                <li>{{ names().get(id) }}</li>
              }
            </ol>
          </div>
        }
      </div>
      <div aeFooter class="flex flex-wrap gap-2">
        <button
          aeButton
          variant="primary"
          [disabled]="chosen().length < 2"
          [loading]="sending()"
          (click)="send()"
        >
          Ajouter ce lien
        </button>
        <button aeButton variant="quiet" (click)="closed.emit()">
          Annuler
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkDrawer {
  protected readonly kinds = LINKS;
  protected readonly kindList = Object.entries(LINKS);

  readonly book = input.required<DraftBook>();

  /** The course from which the drawer was opened */
  readonly courseId = input.required<string>();
  readonly sending = input(false);
  readonly added = output<{
    kind: LessonLink['kind'];
    isRequired: boolean;
    lessonIds: string[];
  }>();
  readonly closed = output<void>();

  protected readonly kind = signal<LessonLink['kind']>('together');
  protected readonly isRequired = signal(true);
  protected readonly shownId = linkedSignal(() => this.courseId());
  protected readonly chosen = signal<string[]>([]);

  protected readonly courses = computed(() =>
    this.book()
      .board.courses.map(({ id, subject, groups }) => ({
        id,
        name: `${subject.name}, ${listed(groups.map(({ name }) => name))}`,
      }))
      .sort((one, other) => one.name.localeCompare(other.name, 'fr')),
  );
  private readonly named = computed(() => {
    const counts = new Map<string, number>();
    return [...this.book().lessons.values()].map((lesson) => {
      const { id, courseId, countedMinutes } = lesson;
      const number = (counts.get(courseId) ?? 0) + 1;
      counts.set(courseId, number);
      const name = `Séance ${number}, ${formatHours(countedMinutes)}`;
      return {
        id,
        courseId,
        name,
        full: `${this.book().nameOf(lesson)}, ${name.toLowerCase()}`,
      };
    });
  });
  protected readonly lessons = computed(() =>
    this.named().filter(({ courseId }) => courseId === this.shownId()),
  );
  protected readonly names = computed(
    () => new Map(this.named().map(({ id, full }) => [id, full])),
  );

  protected chooseKind(kind: string) {
    this.kind.set(kind as LessonLink['kind']);
  }

  protected toggle(id: string, isIn: boolean) {
    this.chosen.update((ids) =>
      isIn ? [...ids, id] : ids.filter((one) => one !== id),
    );
  }

  protected send() {
    this.added.emit({
      kind: this.kind(),
      isRequired: this.isRequired(),
      lessonIds: this.chosen(),
    });
  }
}
