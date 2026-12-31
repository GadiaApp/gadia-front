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
import { Router } from '@angular/router';
import {
  AeBanner,
  AeButton,
  AeEmptyState,
  AeSegmentedControl,
  AeSkeletonRows,
  AeToaster,
  ChoiceOption,
} from '@gadia/aether-ui';
import { map, Observable } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient } from '@core/api-client';
import { NameSearch } from '@shared/name-search';
import { PageLayout } from '@shared/page-layout';
import { counted } from '@shared/texts';

import { classOf } from '../absences/absence-texts';
import { fullDay, writeMinute } from '../timetable/schedule';
import { injectContent } from './content';
import { EntryDrawer } from './entry-drawer';
import { EntryLines } from './entry-lines';
import { IncidentDrawer } from './incident-drawer';
import { IncidentLines } from './incident-lines';
import { LoadProblem } from './load-problem';
import { MeasureDrawer } from './measure-drawer';
import { MeasureLines } from './measure-lines';
import { Entry, Incident, Measure, Pupil } from './record-texts';

const VIEWS = {
  incidents: 'Incidents',
  suivre: 'À suivre',
  sanctions: 'À décider',
  carnet: 'Carnet',
  moi: 'Mes saisies',
} as const;

type View = keyof typeof VIEWS;

interface Watched {
  id: string;
  pupil: Pupil;
  startsOn: string | null;
  startMinute: number | null;
  endMinute: number | null;
  room: { name: string } | null;
  task: string | null;
}

interface Shown {
  incidents?: Incident[];
  measures?: Measure[];
  entries?: Entry[];
  detentions?: Watched[];

  /** Incidents of the own family of the reader, that a colleague handles */
  ownFamilyCount?: number;
}

/**
 * Incidents, punishments and words to the families. A teacher only sees what they have written; the
 * school life sees what is left to do.
 */
@Component({
  selector: 'gadia-follow-up',
  imports: [
    AeBanner,
    AeButton,
    AeEmptyState,
    AeSegmentedControl,
    AeSkeletonRows,
    EntryDrawer,
    EntryLines,
    IncidentDrawer,
    IncidentLines,
    LoadProblem,
    MeasureDrawer,
    MeasureLines,
    NameSearch,
    PageLayout,
  ],
  template: `
    <gadia-page-layout>
      <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div class="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
          <h1 class="ae-pagehead__title">Suivi des élèves</h1>
          <p class="ae-ui ae-muted">
            {{
              canHandle
                ? 'Ce qui reste à traiter, et ce que lisent les familles.'
                : 'Ce que vous avez signalé, donné et écrit.'
            }}
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button aeButton icon="flag" (click)="opened.set('incident')">
            Signaler un incident
          </button>
          @if (canHandle) {
            <button aeButton (click)="opened.set('sanction')">
              Préparer une sanction
            </button>
          }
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
      </div>
      @if (canHandle) {
        <div class="flex flex-col gap-4">
          <div class="max-w-md">
            <gadia-name-search
              label="Ouvrir le dossier d’un élève"
              [ask]="ask"
              [describe]="classOf"
              (picked)="openRecord($event)"
            />
          </div>
          <div class="overflow-x-auto">
            <ae-segmented-control
              label="Ce qui est montré"
              [options]="views"
              [value]="view()"
              (valueChange)="goTo($event)"
            />
          </div>
        </div>
      }
      <gadia-load-problem [text]="shown.problem()" (retried)="shown.load()" />
      @if (shown.content(); as known) {
        @if (known.ownFamilyCount; as count) {
          <ae-banner tone="info" heading="Un collègue doit s’en occuper">
            {{ counted(count, 'incident concerne', 'incidents concernent') }}
            votre famille : vous ne pouvez pas les ouvrir.
          </ae-banner>
        }
        @if (isEmpty()) {
          <div class="ae-card">
            <ae-empty-state icon="check-circle" [heading]="nothing().heading">
              {{ nothing().text }}
            </ae-empty-state>
          </div>
        }
        @if (known.detentions?.length) {
          <section class="flex flex-col gap-3" aria-labelledby="watch">
            <h2 id="watch" class="ae-heading">Retenues à surveiller</h2>
            <ul class="ae-card flex flex-col gap-3 p-4">
              @for (one of known.detentions; track one.id) {
                <li>
                  <p class="ae-body">
                    <strong
                      >{{ one.pupil.firstName }}
                      {{ one.pupil.lastName }}</strong
                    >
                    <span class="ae-ui ae-muted">{{ classOf(one.pupil) }}</span>
                  </p>
                  <p class="ae-small ae-muted">{{ hoursOf(one) }}</p>
                  @if (one.task) {
                    <p class="ae-small">À faire : {{ one.task }}</p>
                  }
                </li>
              }
            </ul>
          </section>
        }
        @if (known.incidents?.length) {
          <section class="flex flex-col gap-3" aria-labelledby="incidents">
            <h2 id="incidents" class="ae-heading">
              {{
                canHandle && view() === 'moi' ? 'Mes signalements' : 'Incidents'
              }}
            </h2>
            <gadia-incident-lines
              label="Incidents"
              [readonly]="view() === 'moi'"
              [incidents]="known.incidents!"
            />
          </section>
        }
        @if (known.measures?.length) {
          <section class="flex flex-col gap-3" aria-labelledby="measures">
            <h2 id="measures" class="ae-heading">
              {{
                view() === 'sanctions'
                  ? 'Sanctions préparées'
                  : 'Punitions et sanctions'
              }}
            </h2>
            <gadia-measure-lines
              label="Punitions et sanctions"
              [measures]="known.measures!"
              (changed)="shown.load()"
            />
          </section>
        }
        @if (known.entries?.length) {
          <section class="flex flex-col gap-3" aria-labelledby="entries">
            <h2 id="entries" class="ae-heading">Mots aux familles</h2>
            <gadia-entry-lines
              label="Mots aux familles"
              [entries]="known.entries!"
              (changed)="shown.load()"
            />
          </section>
        }
      } @else if (!shown.problem()) {
        <ae-skeleton-rows [rows]="5" />
      }
    </gadia-page-layout>
    @switch (opened()) {
      @case ('incident') {
        <gadia-incident-drawer
          (done)="finish($event)"
          (closed)="opened.set(null)"
        />
      }
      @case ('punishment') {
        <gadia-measure-drawer
          (done)="finish($event)"
          (closed)="opened.set(null)"
        />
      }
      @case ('sanction') {
        <gadia-measure-drawer
          [decision]="true"
          (done)="finish($event)"
          (closed)="opened.set(null)"
        />
      }
      @case ('entry') {
        <gadia-entry-drawer
          (done)="finish($event)"
          (closed)="opened.set(null)"
        />
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FollowUp {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly toaster = inject(AeToaster);
  protected readonly canHandle = inject(Abilities).can('record.handle');
  protected readonly counted = counted;
  protected readonly classOf = classOf;
  protected readonly views = Object.entries(VIEWS).map(
    ([value, label]): ChoiceOption<View> => ({ value: value as View, label }),
  );

  /** "suivre", in the address */
  readonly vue = input<string>();
  protected readonly view = computed((): View => {
    const asked = this.vue();
    if (!this.canHandle) return 'moi';
    return asked && asked in VIEWS ? (asked as View) : 'incidents';
  });
  protected readonly opened = signal<
    'incident' | 'punishment' | 'sanction' | 'entry' | null
  >(null);
  protected readonly shown = injectContent(() => this.read());

  protected readonly isEmpty = computed(() => {
    const { incidents, measures, entries, detentions } =
      this.shown.content() ?? {};
    return [incidents, measures, entries, detentions].every(
      (list) => !list?.length,
    );
  });
  protected readonly nothing = computed(() => {
    switch (this.view()) {
      case 'incidents':
        return {
          heading: 'Aucun incident à traiter',
          text: 'Ceux que les professeurs signalent arrivent ici.',
        };
      case 'suivre':
        return {
          heading: 'Rien à suivre',
          text: 'Les devoirs et les retenues sans résultat arrivent ici.',
        };
      case 'sanctions':
        return {
          heading: 'Aucune sanction à décider',
          text: 'Celles qui sont préparées attendent ici la décision de la direction.',
        };
      case 'carnet':
        return {
          heading: 'Aucun mot',
          text: 'Les mots écrits aux familles cette année arrivent ici.',
        };
      case 'moi':
        return {
          heading: 'Rien pour le moment',
          text: 'Vos signalements, vos punitions et vos mots restent ici.',
        };
    }
  });

  constructor() {
    effect(() => {
      this.view();
      untracked(() => this.shown.restart());
    });
  }

  protected readonly ask = (name: string) =>
    this.api
      .call('pupil_record.search', { query: { name } })
      .pipe(map(({ pupils }) => pupils));

  private read(): Observable<Shown> {
    switch (this.view()) {
      case 'incidents':
        return this.api.call('incidents.index', { query: { state: 'open' } });
      case 'suivre':
        return this.api.call('measures.index', { query: { view: 'todo' } });
      case 'sanctions':
        return this.api.call('measures.index', { query: { view: 'prepared' } });
      case 'carnet':
        return this.api.call('notebook.index');
      case 'moi':
        return this.api.call('pupil_record.mine');
    }
  }

  protected hoursOf({ startsOn, startMinute, endMinute, room }: Watched) {
    const hours = `${fullDay(startsOn!)}, de ${writeMinute(startMinute!)} à ${writeMinute(endMinute!)}`;
    return room ? `${hours}, ${room.name}` : hours;
  }

  protected goTo(view: View | null) {
    void this.router.navigate([], {
      queryParams: { vue: view === 'incidents' ? null : view },
    });
  }

  protected openRecord({ id }: Pupil) {
    void this.router.navigate(['/suivi/eleves', id]);
  }

  protected finish(text: string) {
    this.opened.set(null);
    this.toaster.show(text, { tone: 'success' });
    this.shown.load();
  }
}
