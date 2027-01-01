import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeBanner,
  AeCheckbox,
  AeField,
  AeInput,
  AeSkeletonRows,
} from '@gadia/aether-ui';
import { switchMap, timer } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure } from '@core/api-client';
import { today } from '@shared/dates';

import { describeFormFailure, FormDraft, sentDraft } from './form-texts';

/** Long enough to end a word: each preview is drawn by the server */
const WAIT_MS = 700;

/**
 * The texts of a form, beside the sheet that they give on paper. The sheet follows what is typed.
 */
@Component({
  selector: 'gadia-form-fields',
  imports: [AeBanner, AeCheckbox, AeField, AeInput, AeSkeletonRows, RouterLink],
  template: `
    <div class="flex min-w-0 flex-[1_1_380px] flex-col gap-6">
      <ng-content />
      <section class="flex flex-col gap-4" aria-labelledby="form-question">
        <h2 id="form-question" class="ae-heading">La question</h2>
        <ae-field label="Titre" required>
          <input
            #title
            aeInput
            autocomplete="off"
            maxlength="100"
            [value]="draft().title"
            (input)="change({ title: title.value })"
          />
        </ae-field>
        <ae-field label="Question" required>
          <textarea
            #question
            aeInput
            rows="2"
            maxlength="200"
            [value]="draft().question"
            (input)="change({ question: question.value })"
          ></textarea>
        </ae-field>
      </section>
      <section class="flex flex-col gap-2" aria-labelledby="form-answers">
        <h2 id="form-answers" class="ae-heading">Les réponses possibles</h2>
        <p class="ae-ui ae-muted">
          Ce sont les matières des réglages des groupes de ce niveau, avec le
          même nombre de choix.
          @if (canSet) {
            <a
              routerLink="/annee/preparer/groupes/reglages"
              [queryParams]="{ annee: yearId(), niveau: levelId() }"
              >Voir les réglages</a
            >
          }
        </p>
      </section>
      <section class="flex flex-col gap-4" aria-labelledby="form-return">
        <h2 id="form-return" class="ae-heading">Le retour des feuilles</h2>
        <ae-field
          label="À rendre à qui"
          help="Par exemple : votre professeur principal."
        >
          <input
            #to
            aeInput
            autocomplete="off"
            maxlength="100"
            [value]="draft().giveBackTo"
            (input)="change({ giveBackTo: to.value })"
          />
        </ae-field>
        <ae-field label="Avant le" class="max-w-[220px]">
          <input
            #on
            aeInput
            type="date"
            [min]="today"
            [value]="draft().giveBackOn"
            (input)="change({ giveBackOn: on.value })"
          />
        </ae-field>
        <ae-checkbox
          label="Demander la signature d’un responsable"
          hint="Un cadre est ajouté en bas de la feuille."
          [value]="draft().isSigned"
          (valueChange)="change({ isSigned: $event })"
        />
      </section>
      <ng-content select="[gadiaEnd]" />
    </div>
    <aside
      class="flex min-w-0 flex-[1_1_380px] flex-col gap-3"
      aria-label="Aperçu"
    >
      <h2 class="ae-heading">La feuille imprimée</h2>
      <ae-checkbox label="Voir en gros caractères" [(value)]="isLarge" />
      @if (problem(); as text) {
        <ae-banner tone="warning">{{ text }}</ae-banner>
      } @else if (picture(); as source) {
        <img
          class="w-full border border-border bg-white"
          alt="Aperçu de la feuille, avec un élève inventé"
          [src]="source"
        />
        <p class="ae-small ae-muted">
          Elle change pendant que vous écrivez. Le nom est un exemple.
        </p>
      } @else if (isComplete()) {
        <ae-skeleton-rows [rows]="12" />
      } @else {
        <p class="ae-ui ae-muted">Écrivez un titre et une question.</p>
      }
    </aside>
  `,
  host: { class: 'flex flex-wrap items-start gap-8' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormFields {
  private readonly api = inject(ApiClient);

  readonly yearId = input.required<string>();
  readonly levelId = input.required<string>();
  readonly draft = model.required<FormDraft>();

  protected readonly today = today();
  protected readonly canSet = inject(Abilities).can('class.manage');
  protected readonly isLarge = signal(false);
  protected readonly picture = signal('');
  protected readonly problem = signal('');
  readonly isComplete = computed(() => {
    const { title, question } = sentDraft(this.draft());
    return !!title && !!question;
  });

  constructor() {
    effect((onCleanup) => {
      const params = { id: this.yearId() };
      const body = {
        ...sentDraft(this.draft()),
        levelId: this.levelId(),
        isLarge: this.isLarge(),
      };
      if (!this.isComplete()) return;
      const drawing = timer(WAIT_MS)
        .pipe(switchMap(() => this.api.call('forms.preview', { params, body })))
        .subscribe({
          next: ({ svg }) => {
            this.problem.set('');
            this.picture.set(`data:image/svg+xml,${encodeURIComponent(svg)}`);
          },
          error: (failure: ApiFailure) =>
            this.problem.set(describeFormFailure(failure)),
        });
      onCleanup(() => drawing.unsubscribe());
    });
  }

  protected change(part: Partial<FormDraft>) {
    this.draft.update((draft) => ({ ...draft, ...part }));
  }
}
