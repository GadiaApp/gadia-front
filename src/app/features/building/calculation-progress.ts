import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AeBanner, AeButton } from '@gadia/aether-ui';
import { AeRunSteps } from '@gadia/aether-ui/timetable';

import { formatClock } from '@shared/dates';
import { counted } from '@shared/texts';

import { CalculationStore } from './calculation-store';
import { stepsOf } from './calculation-view';

/** The last ones only: a long calculation finds many */
const SHOWN_BESTS = 5;

/**
 * A calculation that goes on: its step and the best timetable so far. Never how long is left,
 * nobody knows.
 */
@Component({
  selector: 'gadia-calculation-progress',
  imports: [AeBanner, AeButton, AeRunSteps, RouterLink],
  template: `
    @if (store.last(); as last) {
      @if (store.hasNoNews()) {
        <ae-banner tone="warning">
          Pas de nouvelles pour l’instant. Le calcul continue peut-être : la
          page réessaie toute seule.
        </ae-banner>
      } @else if (last.isSilent) {
        <ae-banner tone="warning">
          Le calcul automatique ne répond plus. Gadia réessaie pendant une
          demi-heure, sans rien perdre.
        </ae-banner>
      }
      <div class="flex flex-col gap-5 lg:flex-row lg:items-start">
        <section
          class="ae-card flex min-w-0 flex-1 flex-col gap-3 p-5"
          aria-labelledby="steps-title"
        >
          <h2 id="steps-title" class="ae-h3">Étapes</h2>
          <ae-run-steps [steps]="steps().steps" [current]="steps().current" />
        </section>
        <aside class="flex flex-none flex-col gap-4 lg:w-[380px]">
          <section class="ae-card flex flex-col gap-3 p-5">
            <div role="status">
              <h2 class="ae-h3">{{ bestText() }}</h2>
              <p class="ae-ui ae-muted">
                {{
                  last.unplacedCount === null
                    ? 'Le nombre de séances placées apparaîtra ici.'
                    : 'Dans la meilleure grille trouvée.'
                }}
              </p>
            </div>
            @if (bests().length) {
              <table class="ae-ui w-full">
                <caption class="ae-sr">
                  Meilleures grilles trouvées
                </caption>
                <thead>
                  <tr class="ae-small ae-muted">
                    <th scope="col" class="py-1 text-left">Trouvée à</th>
                    <th scope="col" class="py-1 text-right">
                      Séances sans place
                    </th>
                  </tr>
                </thead>
                <tbody>
                  @for (best of bests(); track best.foundAt) {
                    <tr class="border-t border-border">
                      <td class="py-2">{{ formatClock(best.foundAt) }}</td>
                      <td class="py-2 text-right">{{ best.unplacedCount }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </section>
          <section class="ae-card flex flex-col gap-3 p-5">
            <p class="ae-ui">
              <strong>Vous pouvez fermer cette page et revenir.</strong>
              Le résultat est gardé 30 jours.
            </p>
            <a
              aeButton
              variant="primary"
              routerLink="/emploi-du-temps/construire"
              queryParamsHandling="preserve"
              >Revenir à « Construire »</a
            >
            <button
              aeButton
              icon="stop-circle"
              [disabled]="last.state === 'stopping'"
              [loading]="store.sending()"
              (click)="store.stop()"
            >
              {{
                last.state === 'stopping'
                  ? 'Arrêt en cours…'
                  : 'Arrêter et garder la meilleure grille'
              }}
            </button>
          </section>
        </aside>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalculationProgress {
  protected readonly store = inject(CalculationStore);
  protected readonly formatClock = formatClock;

  protected readonly steps = computed(() => stepsOf(this.store.last()!));
  protected readonly bests = computed(() =>
    (this.store.last()?.bests ?? []).slice(-SHOWN_BESTS),
  );
  protected readonly bestText = computed(() => {
    const count = this.store.last()?.unplacedCount ?? null;
    if (count === null) return 'Pas encore de grille';
    return count
      ? counted(count, 'séance sans place', 'séances sans place')
      : 'Toutes les séances ont une place';
  });
}
