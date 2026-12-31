import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AeBanner,
  AeButton,
  AeLine,
  AeLines,
  AeLineText,
  AeToaster,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { formatWeekday } from '@shared/dates';
import { listed } from '@shared/texts';

import { writeMinute } from '../timetable/schedule';

type Offer = Response<'substitution_offers.mine'>['offers'][number];

/**
 * Lessons that the school asks this person to take. The first colleague who accepts has it, so the
 * list is read again after each answer. Without an answer, the home stays as it is.
 */
@Component({
  selector: 'gadia-lesson-offers',
  imports: [AeBanner, AeButton, AeLine, AeLines, AeLineText],
  template: `
    @if (problem()) {
      <ae-banner tone="danger">{{ problem() }}</ae-banner>
    }
    @if (offers().length) {
      <section class="flex flex-col gap-3" aria-labelledby="offers">
        <h2 id="offers" class="ae-heading">Remplacements à prendre</h2>
        <ul aeLines layout="roomy">
          @for (offer of offers(); track offer.id) {
            <li aeLine>
              <div aeLineText>
                <p class="ae-body ae-strong">{{ titleOf(offer) }}</p>
                <p class="ae-ui ae-muted">
                  {{ offer.isTaken ? 'Un collègue l’a pris.' : placeOf(offer) }}
                </p>
              </div>
              @if (!offer.isTaken) {
                <button
                  aeButton
                  variant="primary"
                  [attr.aria-label]="'Je le prends : ' + titleOf(offer)"
                  [loading]="sending() === offer.id"
                  (click)="answer(offer, true)"
                >
                  Je le prends
                </button>
                <button
                  aeButton
                  [attr.aria-label]="'Je ne peux pas : ' + titleOf(offer)"
                  [disabled]="sending() === offer.id"
                  (click)="answer(offer, false)"
                >
                  Je ne peux pas
                </button>
              }
            </li>
          }
        </ul>
      </section>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LessonOffers {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  private readonly destroyed = inject(DestroyRef);
  protected readonly offers = signal<Offer[]>([]);
  protected readonly sending = signal<string | null>(null);
  protected readonly problem = signal('');

  constructor() {
    this.load();
  }

  protected titleOf({ lesson }: Offer) {
    const { date, startMinute, endMinute, groups } = lesson;
    const hours = `${writeMinute(startMinute)} à ${writeMinute(endMinute)}`;
    return `${formatWeekday(date)}, ${hours}, ${listed(groups)}`;
  }

  protected placeOf({ lesson }: Offer) {
    return [lesson.subject, listed(lesson.rooms)].filter(Boolean).join(', ');
  }

  protected answer(offer: Offer, isTaken: boolean) {
    if (this.sending()) return;
    this.sending.set(offer.id);
    this.problem.set('');
    const name = isTaken
      ? 'substitution_offers.take'
      : 'substitution_offers.decline';
    this.api.call(name, { params: { id: offer.id } }).subscribe({
      next: () => {
        const text = isTaken
          ? 'Le cours est à vous. Il est dans votre emploi du temps.'
          : 'Réponse envoyée.';
        this.toaster.show(text, { tone: 'success' });
        this.finish();
      },
      error: (failure: ApiFailure) => {
        this.problem.set(describeFailure(failure));
        this.finish();
      },
    });
  }

  private finish() {
    this.sending.set(null);
    this.load();
  }

  private load() {
    this.api
      .call('substitution_offers.mine')
      .pipe(takeUntilDestroyed(this.destroyed))
      .subscribe({
        next: ({ offers }) => this.offers.set(offers),
        error: () => {},
      });
  }
}
