import {
  ChangeDetectionStrategy,
  Component,
  computed,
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
import { forkJoin } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';

import { ReasonDrawer } from './reason-drawer';

type Reason = Response<'absence_reasons.index'>['reasons'][number];

const LONGEST_DELAY = 60;

/**
 * Reasons that the school gives to the absences, and when a roll call starts to be missing.
 */
@Component({
  selector: 'gadia-attendance-form',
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
    ReasonDrawer,
  ],
  template: `
    <ae-page-section
      heading="Appel et absences"
      detail="Ce que la vie scolaire voit et peut choisir."
    >
      @if (problem() || change.problem(); as text) {
        <ae-banner tone="danger">
          {{ text }}
          @if (!reasons()) {
            <button aeActions aeButton size="sm" (click)="load()">
              Réessayer
            </button>
          }
        </ae-banner>
      }
      @if (reasons(); as list) {
        <form
          class="flex flex-wrap items-start gap-3"
          (submit)="$event.preventDefault(); saveDelay(delay.value)"
        >
          <ae-field
            label="Signaler un appel qui manque après, en minutes"
            help="À partir du début du cours, de 1 à 60."
          >
            <input
              #delay
              aeInput
              required
              type="number"
              min="1"
              [max]="longest"
              [value]="rollCallDelay()"
            />
          </ae-field>
          <button
            aeButton
            type="submit"
            class="self-center"
            [disabled]="change.sending()"
          >
            Enregistrer le délai
          </button>
        </form>
        <h3 class="ae-subheading">Motifs d’absence</h3>
        <ul aeLines aria-label="Motifs d’absence">
          @for (one of list; track one.id) {
            <li aeLine>
              <div aeLineText>
                <p class="ae-body ae-strong">{{ one.name }}</p>
                <span class="flex flex-wrap gap-2">
                  @if (one.isWithdrawn) {
                    <ae-badge>Plus proposé</ae-badge>
                  }
                  <ae-badge [tone]="one.isValid ? 'success' : 'warning'">{{
                    one.isValid ? 'Valable' : 'Non valable'
                  }}</ae-badge>
                  @if (!one.isCounted) {
                    <ae-badge>Ne compte pas</ae-badge>
                  }
                  @if (one.isHealth) {
                    <ae-badge>Santé</ae-badge>
                  }
                  @if (!one.isShownToFamily) {
                    <ae-badge>Caché aux familles</ae-badge>
                  }
                </span>
              </div>
              <div
                role="group"
                class="flex flex-wrap gap-2"
                [attr.aria-label]="one.name"
              >
                @if (one.isWithdrawn) {
                  <button
                    aeButton
                    size="sm"
                    [disabled]="change.sending()"
                    (click)="offerAgain(one)"
                  >
                    Proposer de nouveau
                  </button>
                } @else {
                  <button aeButton size="sm" (click)="edited.set(one)">
                    Modifier
                  </button>
                  <button
                    aeButton
                    size="sm"
                    variant="quiet"
                    [disabled]="change.sending()"
                    (click)="remove(one)"
                  >
                    Retirer
                  </button>
                }
              </div>
            </li>
          }
        </ul>
        <p class="ae-small ae-muted">
          Un motif retiré reste sur les absences qui l’ont déjà.
        </p>
        <button
          aeButton
          icon="plus"
          class="self-start"
          (click)="isAdding.set(true)"
        >
          Ajouter un motif
        </button>
      } @else if (!problem()) {
        <ae-skeleton-rows [rows]="3" />
      }
    </ae-page-section>
    @if (isAdding() || edited()) {
      <gadia-reason-drawer
        [reason]="edited()"
        (done)="finish($event)"
        (closed)="close()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttendanceForm {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  protected readonly change = injectChange();
  protected readonly longest = LONGEST_DELAY;

  /** Null until the first answer */
  private readonly known = signal<Reason[] | null>(null);
  protected readonly reasons = computed(() => {
    const known = this.known();
    return (
      known &&
      [...known].sort(
        (one, other) =>
          Number(one.isWithdrawn) - Number(other.isWithdrawn) ||
          one.name.localeCompare(other.name, 'fr'),
      )
    );
  });
  protected readonly rollCallDelay = signal(0);
  protected readonly problem = signal('');
  protected readonly isAdding = signal(false);
  protected readonly edited = signal<Reason | undefined>(undefined);

  constructor() {
    this.load();
  }

  protected load() {
    forkJoin({
      settings: this.api.call('attendance.settings'),
      list: this.api.call('absence_reasons.index'),
    }).subscribe({
      next: ({ settings, list }) => {
        this.problem.set('');
        this.rollCallDelay.set(settings.rollCallDelay);
        this.known.set(list.reasons);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected saveDelay(typed: string) {
    const body = { rollCallDelay: Number(typed) };
    this.change.send(this.api.call('attendance.configure', { body }), () => {
      this.rollCallDelay.set(body.rollCallDelay);
      this.toaster.show('Délai enregistré.', { tone: 'success' });
    });
  }

  protected offerAgain({ id }: Reason) {
    const sent = { params: { id }, body: { isWithdrawn: false } };
    this.change.send(this.api.call('absence_reasons.update', sent), () =>
      this.finish('Motif proposé de nouveau.'),
    );
  }

  protected remove({ id }: Reason) {
    this.change.send(
      this.api.call('absence_reasons.remove', { params: { id } }),
      () => this.finish('Motif retiré.'),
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
