import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeCheckbox,
  AeEffects,
  AeFooter,
  AeModal,
  AeNote,
  IconName,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { SchoolYear, yearName } from '@core/school-years';
import { injectChange } from '@shared/change';
import { counted } from '@shared/texts';

/**
 * Asks before it empties a year that is being prepared, and says what goes and what stays.
 */
@Component({
  selector: 'gadia-reset-year',
  imports: [
    AeBanner,
    AeButton,
    AeCheckbox,
    AeEffects,
    AeFooter,
    AeModal,
    AeNote,
  ],
  template: `
    <ae-modal
      [heading]="'Repartir de zéro pour ' + name() + ' ?'"
      [(open)]="open"
    >
      <div class="flex flex-col gap-5">
        @if (change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <ae-effects heading="Ce qui va être effacé" [effects]="effects()" />
        <ae-checkbox
          label="Garder les vœux et les réglages"
          hint="Spécialités, options, élèves à séparer ou à réunir, taille des groupes et des classes."
          [(value)]="keepsWishes"
        />
        <ae-note class="ae-ui" icon="shield-check"
          ><strong>L’année en cours ne change pas.</strong> Les élèves, les
          matières, le calendrier et les questionnaires papier restent
          aussi.</ae-note
        >
        <p class="ae-ui ae-strong">Vous ne pourrez pas revenir en arrière.</p>
      </div>
      <ng-container aeFooter>
        <button aeButton (click)="open.set(false)">Ne rien effacer</button>
        <button
          aeButton
          variant="danger"
          [loading]="change.sending()"
          (click)="reset()"
        >
          Repartir de zéro
        </button>
      </ng-container>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetYear {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();

  readonly year = input.required<SchoolYear>();
  readonly open = model(false);

  /** Says what was erased */
  readonly emptied = output<string>();

  protected readonly keepsWishes = signal(true);
  protected readonly name = computed(() => yearName(this.year()));
  protected readonly effects = computed(() => {
    const effects: { icon: IconName; text: string }[] = [
      {
        icon: 'users-three',
        text: 'Toutes les classes et tous les groupes de la rentrée, avec les élèves déjà placés.',
      },
      {
        icon: 'book-open-text',
        text: 'Tous les enseignements de la rentrée, avec leurs professeurs.',
      },
      {
        icon: 'squares-four',
        text: 'Les groupes et les classes proposés par Gadia.',
      },
    ];
    return this.keepsWishes()
      ? effects
      : [
          ...effects,
          {
            icon: 'warning' as const,
            text: 'Les vœux, les options changées à la main, les élèves à séparer ou à réunir, et les réglages.',
          },
        ];
  });

  protected reset() {
    const call = this.api.call('next_year.reset', {
      params: { id: this.year().id },
      body: { keepsWishes: this.keepsWishes() },
    });
    this.change.send(call, ({ groups, courses }) => {
      const places = counted(groups, 'classe ou groupe', 'classes et groupes');
      this.open.set(false);
      this.emptied.emit(
        `${places} et ${counted(courses, 'enseignement')} effacés. Vous repartez de zéro.`,
      );
    });
  }
}
