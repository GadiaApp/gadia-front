import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  AeActions,
  AeBanner,
  AeButton,
  AePageSection,
  AePicks,
  AeToaster,
} from '@gadia/aether-ui';

import { Response } from '@core/api-client';
import { SchoolYears } from '@core/school-years';
import { Done } from '@features/class-forms/enrolment-texts';
import { injectReturn, LeaveSchool } from '@features/class-forms/leave-school';
import { formatDay, formatPeriod, today } from '@shared/dates';
import { listed } from '@shared/texts';

/**
 * Where a pupil is in the school, and their departure when there is one.
 */
@Component({
  selector: 'gadia-schooling-panel',
  imports: [AeActions, AeBanner, AeButton, AePageSection, AePicks, LeaveSchool],
  template: `
    <ae-page-section
      heading="Scolarité"
      detail="La classe et les groupes de cet élève, depuis son arrivée, et son départ."
    >
      <div class="flex flex-col items-start gap-4">
        <p>{{ places() || 'Aucune classe et aucun groupe aujourd’hui.' }}</p>
        @if (pupil().departure; as lastDay) {
          <ae-banner class="self-stretch" tone="info" [heading]="notice()">
            Le dernier jour est le {{ formatDay(lastDay) }}.
            <ng-container aeActions>
              <button aeButton size="sm" (click)="isLeaving.set(true)">
                Changer le dernier jour
              </button>
              <button aeButton size="sm" (click)="comeBack()">
                Annuler le départ
              </button>
            </ng-container>
          </ae-banner>
        } @else if (pupil().groups.length) {
          <button aeButton icon="sign-out" (click)="isLeaving.set(true)">
            Quitte l’établissement
          </button>
        }
        @if (pupil().history?.length) {
          <h3 class="ae-label">Parcours</h3>
          <ul aePicks class="self-stretch" aria-label="Parcours">
            @for (one of pupil().history; track one.id) {
              <li>
                <div
                  class="flex flex-1 flex-wrap items-center gap-x-2.5 py-2 pr-2"
                >
                  <strong class="ae-ui">{{ one.name }}</strong>
                  &ngsp;<span class="ae-small ae-muted flex-1">{{
                    one.kind === 'class' ? 'Classe' : 'Groupe'
                  }}</span>
                  &ngsp;<span class="ae-small">{{
                    formatPeriod(one.startsOn, one.endsOn)
                  }}</span>
                </div>
              </li>
            }
          </ul>
        }
      </div>
    </ae-page-section>
    @if (isLeaving() && years.current(); as year) {
      <gadia-leave-school
        [pupils]="[pupil()]"
        [year]="year"
        [known]="pupil().departure"
        [finish]="finish"
        (closed)="isLeaving.set(false)"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SchoolingPanel {
  private readonly toaster = inject(AeToaster);
  private readonly cancel = injectReturn();
  private readonly destroyRef = inject(DestroyRef);
  protected readonly years = inject(SchoolYears);

  readonly pupil = input.required<Response<'pupils.show'>>();
  readonly changed = output<void>();

  protected readonly formatDay = formatDay;
  protected readonly formatPeriod = formatPeriod;
  protected readonly isLeaving = signal(false);
  protected readonly places = computed(() =>
    listed(this.pupil().groups.map(({ name }) => name)),
  );
  protected readonly notice = computed(() =>
    (this.pupil().departure ?? '') < today()
      ? 'Cet élève a quitté l’établissement.'
      : 'Cet élève va quitter l’établissement.',
  );

  /** The page can be left when a departure is undone: there is nothing to read again then */
  protected readonly finish = ({ text, undo }: Done) => {
    this.toaster.show(text, {
      tone: 'success',
      action: undo && { label: 'Annuler', run: undo },
    });
    if (this.destroyRef.destroyed) return;
    this.isLeaving.set(false);
    this.changed.emit();
  };

  protected comeBack() {
    this.cancel([this.pupil()], this.finish);
  }
}
