import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import {
  AeBreadcrumbs,
  AeButton,
  AeEmptyState,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import { forkJoin } from 'rxjs';

import { ApiClient } from '@core/api-client';
import { PageLayout } from '@shared/page-layout';
import { nameOf } from '@shared/person-name';

import { injectContent } from './content';
import { EntryDrawer } from './entry-drawer';
import { EntryLines } from './entry-lines';
import { IncidentLines } from './incident-lines';
import { LoadProblem } from './load-problem';
import { MeasureDrawer } from './measure-drawer';
import { MeasureLines } from './measure-lines';

/**
 * Everything that is noted about one pupil. Who has been here is written in the log.
 */
@Component({
  selector: 'gadia-pupil-record-page',
  imports: [
    AeBreadcrumbs,
    AeButton,
    AeEmptyState,
    AeSkeletonRows,
    EntryDrawer,
    EntryLines,
    IncidentLines,
    LoadProblem,
    MeasureDrawer,
    MeasureLines,
    PageLayout,
  ],
  template: `
    <gadia-page-layout>
      <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div class="flex min-w-0 flex-col gap-1.5">
          <ae-breadcrumbs [items]="path()" />
          <h1 class="ae-pagehead__title">
            {{ pupil() ? nameOf(pupil()!) : 'Dossier d’un élève' }}
          </h1>
          <p class="ae-ui ae-muted min-h-[1lh]">{{ pupil()?.className }}</p>
        </div>
        @if (pupil()) {
          <div class="flex flex-wrap gap-2">
            <button aeButton (click)="opened.set('sanction')">
              Préparer une sanction
            </button>
            <button aeButton (click)="opened.set('punishment')">
              Donner une punition
            </button>
            <button
              aeButton
              variant="primary"
              icon="note-pencil"
              (click)="opened.set('entry')"
            >
              Écrire dans le carnet
            </button>
          </div>
        }
      </div>
      <gadia-load-problem [text]="shown.problem()" (retried)="shown.load()" />
      @if (shown.content()?.record; as known) {
        @if (
          !known.incidents.length &&
          !known.measures.length &&
          !known.entries.length
        ) {
          <div class="ae-card">
            <ae-empty-state icon="check-circle" heading="Rien dans ce dossier">
              Aucun incident, aucune punition, aucun mot.
            </ae-empty-state>
          </div>
        }
        @if (known.measures.length) {
          <section class="flex flex-col gap-3" aria-labelledby="measures">
            <h2 id="measures" class="ae-heading">Punitions et sanctions</h2>
            <gadia-measure-lines
              samePupil
              label="Punitions et sanctions"
              [measures]="known.measures"
              (changed)="shown.load()"
            />
          </section>
        }
        @if (known.incidents.length) {
          <section class="flex flex-col gap-3" aria-labelledby="incidents">
            <h2 id="incidents" class="ae-heading">Incidents</h2>
            <gadia-incident-lines
              label="Incidents"
              [incidents]="known.incidents"
            />
          </section>
        }
        @if (known.entries.length) {
          <section class="flex flex-col gap-3" aria-labelledby="entries">
            <h2 id="entries" class="ae-heading">Mots à la famille</h2>
            <gadia-entry-lines
              samePupil
              label="Mots à la famille"
              [entries]="known.entries"
              (changed)="shown.load()"
            />
          </section>
        }
        <p class="ae-small ae-muted">
          Gadia efface une punition ou un mot après l’année scolaire, et une
          sanction quand la loi le demande.
        </p>
      } @else if (!shown.problem()) {
        <ae-skeleton-rows [rows]="5" />
      }
    </gadia-page-layout>
    @if (opened() === 'entry') {
      <gadia-entry-drawer
        [pupil]="pupil()"
        (done)="finish($event)"
        (closed)="opened.set(null)"
      />
    } @else if (opened()) {
      <gadia-measure-drawer
        [pupil]="pupil()"
        [decision]="opened() === 'sanction'"
        (done)="finish($event)"
        (closed)="opened.set(null)"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PupilRecordPage {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  protected readonly nameOf = nameOf;

  /** In the address */
  readonly id = input.required<string>();
  protected readonly shown = injectContent(() => {
    const params = { id: this.id() };
    return forkJoin({
      record: this.api.call('pupil_record.pupil', { params }),
      person: this.api.call('pupils.show', { params }),
    });
  });
  protected readonly pupil = computed(() => {
    const person = this.shown.content()?.person;
    if (!person) return null;
    const { id, firstName, lastName, groups } = person;
    const className = groups.find(({ kind }) => kind === 'class')?.name ?? null;
    return { id, firstName, lastName, className };
  });
  protected readonly path = computed(() => [
    { label: 'Suivi des élèves', href: '/suivi' },
    { label: this.pupil() ? nameOf(this.pupil()!) : 'Élève' },
  ]);
  protected readonly opened = signal<
    'entry' | 'punishment' | 'sanction' | null
  >(null);

  constructor() {
    effect(() => {
      this.id();
      untracked(() => this.shown.restart());
    });
  }

  protected finish(text: string) {
    this.opened.set(null);
    this.toaster.show(text, { tone: 'success' });
    this.shown.load();
  }
}
