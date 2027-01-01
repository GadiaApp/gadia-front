import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AeActions, AeButton, AeInlineQuestion } from '@gadia/aether-ui';
import { AeOutcome } from '@gadia/aether-ui/timetable';

import { counted } from '@shared/texts';

import { CalculationStore } from './calculation-store';
import {
  describeCause,
  describeFailedCalculation,
  describeProtected,
  FIX_LINKS,
} from './calculation-texts';
import { outcomeOf } from './calculation-view';

/**
 * The end of a calculation. Three answers that must never be taken for one another, and a failure,
 * which is not an answer.
 */
@Component({
  selector: 'gadia-calculation-outcome',
  imports: [
    AeActions,
    AeButton,
    AeInlineQuestion,
    AeOutcome,
    NgTemplateOutlet,
    RouterLink,
  ],
  templateUrl: './calculation-outcome.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalculationOutcome {
  /** The person goes back to the settings, and the result stays */
  readonly settingsAsked = output<void>();

  protected readonly store = inject(CalculationStore);
  protected readonly fixLinks = FIX_LINKS;
  protected readonly isRemoving = signal(false);

  protected readonly last = computed(() => this.store.last()!);
  protected readonly kind = computed(() => outcomeOf(this.last()));
  protected readonly complete = computed(() => {
    const { protects } = this.last();
    return protects.length
      ? {
          heading: 'Une grille sans perdant est proposée',
          text: `${describeProtected(protects)} S’il n’y a rien à gagner, elle est identique à la vôtre. Votre brouillon n’a pas changé.`,
        }
      : {
          heading: 'Une grille complète est trouvée',
          text: 'Toutes les séances envoyées ont une place. C’est une proposition : votre brouillon n’a pas changé.',
        };
  });
  protected readonly unplacedText = computed(() => {
    const count = this.last().unplacedCount;
    return count
      ? `Dans la meilleure grille trouvée, ${counted(count, 'séance n’a pas', 'séances n’ont pas')} de place.`
      : '';
  });
  protected readonly failure = computed(() =>
    describeFailedCalculation(this.last().failure),
  );
  protected readonly causes = computed(() => {
    const names = this.store.names();
    return names
      ? this.last().findings.map((one) => describeCause(one, names))
      : [];
  });

  protected remove() {
    this.store.remove(() => this.store.load());
  }
}
