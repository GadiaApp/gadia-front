import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import {
  AeActions,
  AeBanner,
  AeBreadcrumbs,
  AeButton,
  AePageLinks,
  AeSkeletonRows,
} from '@gadia/aether-ui';

import { PageLayout } from '@shared/page-layout';
import { counted } from '@shared/texts';

import { FormStore } from './form-store';
import { stateOf } from './form-texts';

const PAGES = [
  { id: 'questionnaire', label: 'Questionnaire' },
  { id: 'impression', label: 'Impression' },
  { id: 'scans', label: 'Scans' },
  { id: 'pages', label: 'Compte des pages' },
  { id: 'relecture', label: 'À relire' },
  { id: 'manquantes', label: 'Feuilles manquantes' },
  { id: 'resultats', label: 'Résultats' },
] as const;

/** Those that have something to show before the form is printed */
const BEFORE_PRINT: string[] = ['questionnaire', 'impression'];

/**
 * What the pages of a form share: its name, where it stands, and how to go from one to another.
 */
@Component({
  selector: 'gadia-form-frame',
  imports: [
    AeActions,
    AeBanner,
    AeBreadcrumbs,
    AeButton,
    AePageLinks,
    AeSkeletonRows,
    PageLayout,
  ],
  template: `
    <gadia-page-layout compact>
      <div class="flex flex-col gap-0.5">
        <ae-breadcrumbs [items]="path()" />
        <h1 class="ae-pagehead__title">{{ name() }}</h1>
        <p class="ae-ui ae-muted min-h-[1lh]">{{ summary() }}</p>
      </div>
      <ae-page-links label="Ce questionnaire" [links]="links()" />
      @if (store.problem(); as text) {
        <ae-banner tone="danger">
          {{ text }}
          <button aeActions aeButton size="sm" (click)="store.reload()">
            Réessayer
          </button>
        </ae-banner>
      }
      @if (store.form()) {
        <ng-content />
      } @else if (!store.problem()) {
        <ae-skeleton-rows [rows]="8" />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormFrame {
  protected readonly store = inject(FormStore);

  readonly page = input.required<(typeof PAGES)[number]['id']>();

  protected readonly name = computed(
    () => this.store.form()?.title ?? 'Questionnaire',
  );
  protected readonly path = computed(() => [
    { label: 'Questionnaires papier', link: '/questionnaires' },
    { label: this.name() },
  ]);
  protected readonly summary = computed(() => {
    const form = this.store.form();
    if (!form) return '';
    const parts = [stateOf(form).label, this.store.level()?.name];
    if (form.printedAt) parts.push(counted(form.sheetCount, 'feuille'));
    return parts.filter(Boolean).join(', ');
  });
  protected readonly links = computed(() => {
    const form = this.store.form();
    const count = this.store.toReview().length;
    return PAGES.filter(
      ({ id }) =>
        form?.printedAt || BEFORE_PRINT.includes(id) || id === this.page(),
    ).map(({ id, label }) => ({
      label: id === 'relecture' && count ? `${label}, ${count}` : label,
      current: id === this.page(),
      link: `/questionnaires/${this.store.id()}/${id}`,
    }));
  });
}
