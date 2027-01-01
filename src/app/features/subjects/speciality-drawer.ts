import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  model,
  output,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeCheckbox,
  AeFooter,
  AeLine,
  AeLines,
  AeModal,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import { Observable, of, switchMap } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { listed } from '@shared/texts';

import {
  matchSpecialities,
  OfferedSpeciality,
  Speciality,
} from './specialities';
import { Subject } from './subject-list';

/** An official speciality, or one that the school added. The second one always has its subject */
interface Row {
  key: string;
  name: string;
  hint: string;
  isOffered: boolean;
  match: {
    speciality: Speciality | null;
    subject: Subject | null;
    parts: Subject[];
  };
}

/**
 * The specialities of the general track, where the school ticks those that it offers. One that it
 * does not have yet becomes a subject.
 */
@Component({
  selector: 'gadia-speciality-drawer',
  imports: [
    AeBanner,
    AeButton,
    AeCheckbox,
    AeFooter,
    AeLine,
    AeLines,
    AeModal,
    AeSkeletonRows,
  ],
  template: `
    <ae-modal
      placement="side"
      heading="Spécialités proposées"
      description="Cochez celles de votre lycée. Les élèves ne choisissent que parmi elles."
      [open]="open()"
      (openChange)="show($event)"
    >
      <div class="flex flex-col gap-4">
        @if (problem() || change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        @if (subjects()) {
          <ul aeLines aria-label="Spécialités de la voie générale">
            @for (row of rows(); track row.key) {
              <li aeLine>
                <ae-checkbox
                  tall
                  class="w-full"
                  [label]="row.name"
                  [hint]="row.hint"
                  [value]="row.isOffered"
                  [disabled]="change.sending()"
                  (valueChange)="offer(row, $event)"
                />
              </li>
            }
          </ul>
          <p class="ae-ui ae-muted">
            Une spécialité manque ? Créez la matière dans « Matières », puis
            cochez « Les élèves peuvent la choisir ».
          </p>
        } @else if (!problem()) {
          <ae-skeleton-rows [rows]="8" />
        }
      </div>
      <button aeFooter aeButton variant="primary" (click)="show(false)">
        Terminer
      </button>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpecialityDrawer {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  protected readonly change = injectChange();

  readonly open = model(false);

  /** Once something has changed and the drawer closes */
  readonly changed = output<void>();

  protected readonly subjects = signal<Subject[] | null>(null);
  protected readonly problem = signal('');
  private hasChanged = false;

  protected readonly rows = computed((): Row[] => {
    const subjects = this.subjects() ?? [];
    const matches = matchSpecialities(subjects);
    const official = new Set(matches.map(({ subject }) => subject?.id));
    const others = subjects
      .filter(({ id, isElective }) => isElective && !official.has(id))
      .map((subject) => ({
        key: subject.id,
        name: subject.name,
        hint: 'Ajoutée par votre établissement.',
        isOffered: true,
        match: { speciality: null, subject, parts: [] },
      }));
    const known = matches.map((match) => ({
      key: match.speciality.name,
      name: match.speciality.name,
      hint: this.describe(match),
      isOffered: match.subject?.isElective ?? false,
      match,
    }));
    return [...known, ...others];
  });

  constructor() {
    this.read();
  }

  protected show(isOpen: boolean) {
    this.open.set(isOpen);
    if (!isOpen && this.hasChanged) {
      this.hasChanged = false;
      this.changed.emit();
    }
  }

  protected offer(row: Row, isOffered: boolean) {
    this.change.send(
      this.write(row.match, isOffered),
      () => {
        this.hasChanged = true;
        this.toaster.show(
          `${row.name} ${isOffered ? 'est proposée' : 'n’est plus proposée'}.`,
          { tone: 'success' },
        );
        this.read();
      },
      (failure) => {
        this.read();
        return describeFailure(failure);
      },
    );
  }

  private write(
    { speciality, subject, parts }: Row['match'],
    isElective: boolean,
  ): Observable<unknown> {
    const known = subject
      ? this.api
          .call('subjects.update', {
            params: { id: subject.id },
            body: { isElective, ...(isElective && { isActive: true }) },
          })
          .pipe(switchMap(() => of(subject.id)))
      : this.create(speciality!);
    const hasNewPart = parts.some(({ wholeId }) => !wholeId);
    return known.pipe(
      switchMap((id) =>
        isElective && parts.length > 1 && hasNewPart
          ? this.api.call('subjects.set_parts', {
              params: { id },
              body: { partIds: parts.map((part) => part.id) },
            })
          : of(null),
      ),
    );
  }

  private create({ created, short }: Speciality) {
    return this.api
      .call('subjects.create', {
        body: { name: created, shortName: short, isElective: true },
      })
      .pipe(switchMap(({ id }) => of(id)));
  }

  private describe({ speciality, subject, parts }: OfferedSpeciality) {
    const taught =
      parts.length > 1
        ? `Enseignée en ${parts.length} matières : ${listed(parts.map(({ name }) => name))}.`
        : '';
    const own = subject
      ? `Votre matière : ${subject.name}.`
      : 'La matière sera créée.';
    return [speciality.hint, own, taught].filter(Boolean).join(' ');
  }

  private read() {
    this.api.call('subjects.index').subscribe({
      next: (subjects) => {
        this.problem.set('');
        this.subjects.set(subjects);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }
}
