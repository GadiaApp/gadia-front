import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import {
  AeActions,
  AeBadge,
  AeBanner,
  AeButton,
  AeField,
  AeInput,
  AeLine,
  AeLines,
  AeLineText,
  AePageSection,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';

import { readTime, writeTime } from '../hours/week-plan';
import type { Kind } from '../record/record-texts';
import { KindDrawer } from './kind-drawer';

/**
 * When the families read what is written during the day, and the kinds of incidents
 */
@Component({
  selector: 'gadia-record-form',
  imports: [
    AeActions,
    AeBadge,
    AeBanner,
    AeButton,
    AeField,
    AeInput,
    AeLine,
    AeLines,
    AeLineText,
    AePageSection,
    AeSkeletonRows,
    KindDrawer,
  ],
  template: `
    <ae-page-section
      heading="Suivi des élèves"
      detail="Quand les familles lisent les mots et les punitions, et ce qui peut être signalé."
    >
      @if (problem() || change.problem(); as text) {
        <ae-banner tone="danger">
          {{ text }}
          @if (!kinds()) {
            <button aeActions aeButton size="sm" (click)="load()">
              Réessayer
            </button>
          }
        </ae-banner>
      }
      @if (kinds(); as list) {
        <form
          class="flex flex-col items-start gap-5"
          (submit)="$event.preventDefault(); save()"
        >
          <ae-field
            label="Les familles lisent à partir de"
            help="Entre 7 h et 19 h 59. Après cette heure, c’est le matin suivant. Laissez vide pour montrer tout de suite."
          >
            <input
              #hour
              aeInput
              type="time"
              min="07:00"
              max="19:59"
              [value]="time()"
              (input)="time.set(hour.value)"
            />
          </ae-field>
          <button aeButton type="submit" [loading]="change.sending()">
            Enregistrer cette heure
          </button>
        </form>
        <h3 class="ae-subheading">Types d’incident</h3>
        <ul aeLines aria-label="Types d’incident">
          @for (one of list; track one.id) {
            <li aeLine>
              <div aeLineText>
                <p class="ae-body ae-strong">{{ one.name }}</p>
                @if (one.isWithdrawn) {
                  <span class="flex"><ae-badge>Plus proposé</ae-badge></span>
                }
              </div>
              <div
                role="group"
                class="flex flex-wrap gap-2"
                [attr.aria-label]="one.name"
              >
                @if (!one.isWithdrawn) {
                  <button aeButton size="sm" (click)="edited.set(one)">
                    Renommer
                  </button>
                }
                <button
                  aeButton
                  size="sm"
                  [variant]="one.isWithdrawn ? 'secondary' : 'quiet'"
                  [disabled]="change.sending()"
                  (click)="withdraw(one)"
                >
                  {{ one.isWithdrawn ? 'Proposer de nouveau' : 'Retirer' }}
                </button>
              </div>
            </li>
          }
        </ul>
        <button
          aeButton
          icon="plus"
          class="self-start"
          (click)="isAdding.set(true)"
        >
          Ajouter un type
        </button>
      } @else if (!problem()) {
        <ae-skeleton-rows [rows]="3" />
      }
    </ae-page-section>
    @if (isAdding() || edited()) {
      <gadia-kind-drawer
        [kind]="edited()"
        (done)="finish($event)"
        (closed)="close()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordForm {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  protected readonly change = injectChange();

  /** Null until the first answer */
  protected readonly kinds = signal<Kind[] | null>(null);
  protected readonly time = signal('');
  protected readonly problem = signal('');
  protected readonly isAdding = signal(false);
  protected readonly edited = signal<Kind | undefined>(undefined);

  constructor() {
    this.load();
  }

  protected load() {
    this.api.call('incidents.settings').subscribe({
      next: ({ kinds, publicationMinute }) => {
        this.problem.set('');
        this.kinds.set(kinds);
        this.time.set(
          publicationMinute === null ? '' : writeTime(publicationMinute),
        );
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected save() {
    const publicationMinute = readTime(this.time());
    const sent = { body: { publicationMinute } };
    this.change.send(this.api.call('incidents.configure', sent), () =>
      this.toaster.show('Heure enregistrée.', { tone: 'success' }),
    );
  }

  protected withdraw({ id, isWithdrawn }: Kind) {
    const sent = { params: { id }, body: { isWithdrawn: !isWithdrawn } };
    this.change.send(this.api.call('incidents.change_kind', sent), () =>
      this.finish(isWithdrawn ? 'Type proposé de nouveau.' : 'Type retiré.'),
    );
  }

  protected close() {
    this.isAdding.set(false);
    this.edited.set(undefined);
  }

  protected finish(text: string) {
    this.close();
    this.toaster.show(text, { tone: 'success' });
    this.load();
  }
}
