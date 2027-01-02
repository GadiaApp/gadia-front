import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  model,
  output,
  signal,
} from '@angular/core';
import {
  AeButton,
  AeCheckbox,
  AeFooter,
  AeModal,
  AeNote,
} from '@gadia/aether-ui';

import { SchoolYear, yearName } from '@core/school-years';

/** What to take besides the classes */
export interface CopiedContent {
  withGroups: boolean;
  withCourses: boolean;
}

/**
 * Asks what to take again from the former year, once the next one exists. The classes always come.
 */
@Component({
  selector: 'gadia-copy-year',
  imports: [AeButton, AeCheckbox, AeFooter, AeModal, AeNote],
  template: `
    <ae-modal
      [heading]="'Recopier depuis ' + name()"
      description="Les classes qui manquent sont ajoutées. Rien n’est remplacé."
      [(open)]="open"
    >
      <div class="flex flex-col gap-3">
        <ae-checkbox
          label="Aussi les groupes"
          hint="Laissez décoché si Gadia doit proposer les groupes d’après les vœux."
          [(value)]="withGroups"
        />
        <ae-checkbox
          label="Aussi les enseignements"
          [hint]="
            withGroups()
              ? 'Avec leur matière et leur durée, sans professeur.'
              : 'Ceux des classes entières seulement, sans professeur.'
          "
          [(value)]="withCourses"
        />
        <ae-note class="ae-ui" icon="users-three"
          >Les élèves et les professeurs ne sont pas recopiés.</ae-note
        >
      </div>
      <ng-container aeFooter>
        <button aeButton (click)="open.set(false)">Annuler</button>
        <button aeButton variant="primary" (click)="copy()">Recopier</button>
      </ng-container>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CopyYear {
  /** The year that is copied */
  readonly former = input.required<SchoolYear>();

  /** Whether the year to come has groups already */
  readonly hasGroups = input.required<boolean>();
  readonly open = model(false);
  readonly asked = output<CopiedContent>();

  protected readonly name = computed(() => yearName(this.former()));
  protected readonly withGroups = linkedSignal(() => this.hasGroups());
  protected readonly withCourses = signal(true);

  protected copy() {
    this.open.set(false);
    this.asked.emit({
      withGroups: this.withGroups(),
      withCourses: this.withCourses(),
    });
  }
}
