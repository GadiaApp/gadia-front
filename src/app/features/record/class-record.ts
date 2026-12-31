import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
} from '@angular/core';
import { AeEmptyState, AeSkeletonRows } from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { PageLayout } from '@shared/page-layout';

import { injectContent } from './content';
import { EntryLines } from './entry-lines';
import { LoadProblem } from './load-problem';
import { MeasureLines } from './measure-lines';

/**
 * What the families of a class have read, for its head teachers. The incidents stay with the school
 * life.
 */
@Component({
  selector: 'gadia-class-record',
  imports: [
    AeEmptyState,
    AeSkeletonRows,
    EntryLines,
    LoadProblem,
    MeasureLines,
    PageLayout,
  ],
  template: `
    <gadia-page-layout>
      <div class="flex flex-col gap-0.5">
        <h1 class="ae-pagehead__title">Suivi de ma classe</h1>
        <p class="ae-ui ae-muted">
          Les punitions, les sanctions et les mots que les familles peuvent
          lire.
        </p>
      </div>
      <gadia-load-problem [text]="shown.problem()" (retried)="shown.load()" />
      @if (shown.content(); as known) {
        @if (!known.measures.length && !known.entries.length) {
          <div class="ae-card">
            <ae-empty-state icon="check-circle" heading="Rien cette année" />
          </div>
        }
        @if (known.measures.length) {
          <section class="flex flex-col gap-3" aria-labelledby="measures">
            <h2 id="measures" class="ae-heading">Punitions et sanctions</h2>
            <gadia-measure-lines
              readonly
              label="Punitions et sanctions"
              [measures]="known.measures"
            />
          </section>
        }
        @if (known.entries.length) {
          <section class="flex flex-col gap-3" aria-labelledby="entries">
            <h2 id="entries" class="ae-heading">Mots aux familles</h2>
            <gadia-entry-lines
              readonly
              label="Mots aux familles"
              [entries]="known.entries"
            />
          </section>
        }
      } @else if (!shown.problem()) {
        <ae-skeleton-rows [rows]="5" />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClassRecord implements OnInit {
  private readonly api = inject(ApiClient);
  protected readonly shown = injectContent(() =>
    this.api.call('pupil_record.classes'),
  );

  ngOnInit() {
    this.shown.load();
  }
}
