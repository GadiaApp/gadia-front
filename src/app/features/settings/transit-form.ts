import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import {
  AeBadge,
  AeBanner,
  AeButton,
  AeLine,
  AeLines,
  AeLineText,
  AePageSection,
  AeSearchField,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import { map, Observable } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { Proof } from '@core/proof';
import { formatDay } from '@shared/dates';

import { Network, NetworkStations } from './network-stations';
import { TypedSearch } from './typed-search';

type Entry = Response<'transit.search'>['networks'][number];

/** The limits of the API */
const MOST_NETWORKS = 3;
const MOST_STATIONS = 6;

/** While a timetable is being read */
const POLL = 5000;

/**
 * Transit networks near the school, found in the national catalogue, and the stations whose next
 * departures the displays can show.
 */
@Component({
  selector: 'gadia-transit-form',
  imports: [
    AeBadge,
    AeBanner,
    AeButton,
    AeLine,
    AeLines,
    AeLineText,
    AePageSection,
    AeSearchField,
    AeSkeletonRows,
    NetworkStations,
  ],
  template: `
    <ae-page-section
      heading="Transports des écrans"
      detail="Les arrêts proches dont un écran peut montrer les prochains départs."
    >
      @if (problem()) {
        <ae-banner tone="danger">{{ problem() }}</ae-banner>
      }
      @if (networks(); as list) {
        @for (network of list; track network.id) {
          <section
            class="ae-card flex flex-col gap-3 p-4"
            [attr.aria-label]="network.name"
          >
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="flex min-w-0 flex-col gap-0.5">
                <h3 class="ae-ui ae-strong">{{ network.name }}</h3>
                <p class="ae-small ae-muted" role="status">
                  {{ describe(network) }}
                </p>
              </div>
              <div class="flex items-center gap-2">
                <ae-badge [tone]="network.hasLiveTimes ? 'success' : 'neutral'">
                  {{ network.hasLiveTimes ? 'Temps réel' : 'Horaires prévus' }}
                </ae-badge>
                <button
                  aeButton
                  size="sm"
                  [disabled]="isSending()"
                  (click)="remove(network)"
                >
                  Retirer<span class="ae-sr">&nbsp;{{ network.name }}</span>
                </button>
              </div>
            </div>
            @if (network.readAt) {
              <gadia-network-stations
                [network]="network"
                [canAdd]="stationCount() < mostStations"
                [disabled]="isSending()"
                (chosen)="choose(network, $event)"
                (failed)="problem.set($event)"
              />
            }
          </section>
        }
        @if (stationCount() >= mostStations) {
          <p class="ae-ui ae-muted">
            {{ mostStations }} arrêts sont choisis : c’est le maximum.
          </p>
        }
        @if (list.length < mostNetworks) {
          <ae-search-field
            class="max-w-md"
            label="Chercher un réseau"
            placeholder="Chercher un réseau ou une ville"
            [value]="search.text()"
            (valueChange)="search.type($event ?? '')"
          />
          @if (search.found(); as entries) {
            <ul aeLines aria-label="Réseaux trouvés">
              @for (entry of entries; track entry.resourceId) {
                <li aeLine>
                  <div aeLineText>
                    <p class="ae-ui ae-strong">{{ entry.name }}</p>
                    <p class="ae-small ae-muted">
                      {{ detailOf(entry) }}
                    </p>
                  </div>
                  <button
                    aeButton
                    size="sm"
                    [disabled]="isSending()"
                    (click)="add(entry)"
                  >
                    Suivre<span class="ae-sr">&nbsp;{{ entry.name }}</span>
                  </button>
                </li>
              } @empty {
                <li class="ae-ui ae-muted">
                  Aucun réseau à ce nom. Essayez le nom de la ville ou de
                  l’agglomération.
                </li>
              }
            </ul>
          }
        }
        <p class="ae-small ae-muted">
          Données de transport.data.gouv.fr. Les horaires sont relus chaque
          nuit.
        </p>
      } @else if (!problem()) {
        <ae-skeleton-rows [rows]="2" />
      }
    </ae-page-section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransitForm {
  private readonly api = inject(ApiClient);
  private readonly proof = inject(Proof);
  private readonly toaster = inject(AeToaster);

  /** Null until the first answer */
  protected readonly networks = signal<Network[] | null>(null);
  protected readonly isSending = signal(false);
  protected readonly problem = signal('');
  protected readonly mostNetworks = MOST_NETWORKS;
  protected readonly mostStations = MOST_STATIONS;
  protected readonly stationCount = computed(() =>
    (this.networks() ?? []).reduce(
      (sum, { stations }) => sum + stations.length,
      0,
    ),
  );
  protected readonly search = new TypedSearch<Entry>(
    (search) =>
      this.api
        .call('transit.search', { query: { search } })
        .pipe(map(({ networks }) => networks)),
    (problem) => this.problem.set(problem),
  );
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    this.load();
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      this.search.stop();
    });
  }

  protected describe({ state, validUntil, readAt }: Network) {
    if (state === 'reading') return 'Lecture des horaires, une minute environ…';
    if (state === 'failed')
      return readAt
        ? 'La dernière lecture a échoué. Les horaires précédents restent affichés.'
        : 'Les horaires de ce réseau ne peuvent pas être lus.';
    const today = new Date().toLocaleDateString('sv');
    if (!validUntil || validUntil < today)
      return 'Horaires périmés : le réseau n’en a pas publié de nouveaux.';
    return `Horaires connus jusqu’au ${formatDay(validUntil)}.`;
  }

  protected detailOf({ detail, hasLiveTimes }: Entry) {
    const times = hasLiveTimes ? 'Temps réel' : 'Horaires prévus';
    return [detail, times].filter(Boolean).join('. ');
  }

  protected add({ resourceId }: Entry) {
    this.search.clear();
    this.send(this.api.call('transit.add', { body: { resourceId } }));
  }

  protected remove({ id }: Network) {
    this.send(this.api.call('transit.remove', { params: { id } }));
  }

  protected choose({ id }: Network, stationIds: string[]) {
    this.send(
      this.api.call('transit.choose', { params: { id }, body: { stationIds } }),
    );
  }

  private send(call: Observable<unknown>) {
    this.isSending.set(true);
    this.problem.set('');
    this.proof.before(call).subscribe({
      next: () => {
        this.toaster.show('Réglage enregistré.', { tone: 'success' });
        this.load();
      },
      error: (failure: ApiFailure) => {
        this.isSending.set(false);
        this.problem.set(describeFailure(failure));
      },
      complete: () => this.isSending.set(false),
    });
  }

  private load() {
    clearTimeout(this.timer);
    this.api.call('transit.show').subscribe({
      next: ({ networks }) => {
        this.networks.set(networks);
        if (networks.some(({ state }) => state === 'reading'))
          this.timer = setTimeout(() => this.load(), POLL);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }
}
