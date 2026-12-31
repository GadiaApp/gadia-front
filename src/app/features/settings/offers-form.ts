import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AePageSection,
  AeSkeletonRows,
  AeSwitch,
  AeToaster,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { Proof } from '@core/proof';

/**
 * Whether the school offers its lessons to the teachers. The switch goes back when the change does
 * not reach the server.
 */
@Component({
  selector: 'gadia-offers-form',
  imports: [AeBanner, AePageSection, AeSkeletonRows, AeSwitch],
  template: `
    <ae-page-section
      heading="Remplacements"
      detail="Proposer un cours à plusieurs professeurs libres. Le premier qui accepte l’a."
    >
      @if (problem()) {
        <ae-banner tone="danger">{{ problem() }}</ae-banner>
      }
      @if (isOn() !== null) {
        <ae-switch
          label="Proposer les remplacements aux professeurs"
          [value]="isOn()!"
          [disabled]="isSending()"
          (valueChange)="change($event)"
        />
        <p class="ae-ui ae-muted">
          Un écran de la salle des professeurs peut montrer les cours à prendre.
          Si vous éteignez ce réglage, les propositions en cours sont retirées.
        </p>
      } @else if (!problem()) {
        <ae-skeleton-rows [rows]="1" />
      }
    </ae-page-section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OffersForm {
  private readonly api = inject(ApiClient);
  private readonly proof = inject(Proof);
  private readonly toaster = inject(AeToaster);

  /** Null until the first answer */
  protected readonly isOn = signal<boolean | null>(null);
  protected readonly isSending = signal(false);
  protected readonly problem = signal('');

  constructor() {
    this.api.call('substitution_offers.show_setting').subscribe({
      next: ({ isOn }) => this.isOn.set(isOn),
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected change(isOn: boolean) {
    this.isOn.set(isOn);
    this.isSending.set(true);
    this.problem.set('');
    let isDone = false;
    const body = { isOn };
    this.proof
      .before(this.api.call('substitution_offers.change_setting', { body }))
      .subscribe({
        next: () => {
          isDone = true;
          this.toaster.show('Réglage enregistré.', { tone: 'success' });
        },
        error: (failure: ApiFailure) => {
          this.isSending.set(false);
          this.isOn.set(!isOn);
          this.problem.set(describeFailure(failure));
        },
        complete: () => {
          this.isSending.set(false);
          if (!isDone) this.isOn.set(!isOn);
        },
      });
  }
}
