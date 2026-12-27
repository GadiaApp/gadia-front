import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeBreadcrumbs,
  AeButton,
  AeEmptyState,
  AeSkeletonRows,
  AeStrip,
} from '@gadia/aether-ui';

import { formatClock } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';
import { nameOf } from '@shared/person-name';

import { CalculationOutcome } from './calculation-outcome';
import { CalculationProgress } from './calculation-progress';
import { CalculationSetup } from './calculation-setup';
import { CalculationStore } from './calculation-store';
import { viewOf } from './calculation-view';
import { DraftList } from './draft-list';

const HEADINGS = {
  settings: 'Calculer une grille',
  progress: 'Calcul en cours',
  outcome: 'Résultat du calcul',
};

/**
 * Asks the solver for a timetable of a draft. The draft itself never changes: what is found
 * becomes another draft, once a person has read it.
 */
@Component({
  selector: 'gadia-calculation',
  imports: [
    AeActions,
    AeBanner,
    AeBreadcrumbs,
    AeButton,
    AeEmptyState,
    AeSkeletonRows,
    AeStrip,
    CalculationOutcome,
    CalculationProgress,
    CalculationSetup,
    PageLayout,
    RouterLink,
  ],
  providers: [DraftList, CalculationStore],
  template: `
    <gadia-page-layout compact>
      @if (draft(); as version) {
        <ae-strip gadiaStrip tone="info" icon="eye-slash">
          Brouillon « {{ version.name }} », invisible pour les élèves et les
          professeurs
        </ae-strip>
      }
      <div class="flex flex-col gap-0.5">
        <ae-breadcrumbs [items]="path" />
        <h1 class="ae-pagehead__title">{{ heading() }}</h1>
        <p class="ae-ui ae-muted">{{ detail() }}</p>
      </div>
      @if (list.problem() || store.problem(); as text) {
        <ae-banner tone="danger">
          {{ text }}
          <button aeActions aeButton size="sm" (click)="retry()">
            Réessayer
          </button>
        </ae-banner>
      } @else if (list.versions() && !draft()) {
        <div class="ae-card">
          <ae-empty-state icon="grid-four" heading="Aucun brouillon à calculer">
            <a aeActions aeButton routerLink="/emploi-du-temps/construire"
              >Aller à « Construire »</a
            >
          </ae-empty-state>
        </div>
      } @else if (!store.isReady()) {
        <ae-skeleton-rows />
      } @else if (view() === 'progress') {
        <gadia-calculation-progress />
      } @else if (view() === 'outcome') {
        <gadia-calculation-outcome (settingsAsked)="isAskedAgain.set(true)" />
      } @else if (store.solver()?.isSet) {
        <gadia-calculation-setup />
      } @else {
        <div class="ae-card">
          <ae-empty-state
            icon="plugs"
            heading="Le calcul automatique n’est pas réglé"
          >
            La personne qui gère le serveur peut le relier à Gadia. Vous pouvez
            placer toutes les séances à la main.
            <a
              aeActions
              aeButton
              routerLink="/emploi-du-temps/construire"
              queryParamsHandling="preserve"
              >Placer à la main</a
            >
          </ae-empty-state>
        </div>
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalculationPage {
  protected readonly list = inject(DraftList);
  protected readonly store = inject(CalculationStore);
  protected readonly path = [
    { label: 'Construire', link: '/emploi-du-temps/construire' },
    { label: 'Calcul automatique' },
  ];

  readonly annee = input<string>();
  readonly version = input<string>();

  protected readonly draft = this.list.draft;

  /** The settings, although the last calculation still has a result to read */
  protected readonly isAskedAgain = linkedSignal({
    source: () => this.store.last()?.id,
    computation: () => false,
  });
  protected readonly view = computed(() =>
    this.isAskedAgain() ? 'settings' : viewOf(this.store.last()),
  );
  protected readonly heading = computed(() => HEADINGS[this.view()]);
  protected readonly detail = computed(() => {
    const last = this.store.last();
    if (!last || this.view() === 'settings')
      return 'Le calcul propose, vous décidez. Rien ne change dans votre brouillon.';
    const start = `Lancé à ${formatClock(last.startedAt)} par ${nameOf(last.author)}`;
    if (last.endedAt)
      return `${start}, terminé à ${formatClock(last.endedAt)}.`;
    const end = Date.parse(last.startedAt) + last.maxSeconds * 1000;
    return `${start}. Il s’arrêtera vers ${formatClock(end)} au plus tard.`;
  });

  constructor() {
    this.list.follow(this.annee, this.version);
    effect(() => {
      const id = this.list.draftId();
      if (id) untracked(() => this.store.open(id));
    });
  }

  protected retry() {
    if (this.draft()) this.store.load();
    else this.list.load();
  }
}
