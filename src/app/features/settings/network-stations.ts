import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
} from '@angular/core';
import {
  AeButton,
  AeLine,
  AeLines,
  AeLineText,
  AeSearchField,
} from '@gadia/aether-ui';
import { map } from 'rxjs';

import { ApiClient, Response } from '@core/api-client';

import { TypedSearch } from './typed-search';

export type Network = Response<'transit.show'>['networks'][number];
type Station = Response<'transit.stations'>['stations'][number];

/**
 * Stations of a network: those that the displays can show, and the search of another one. Two towns
 * can have a station with the same name: the map tells them apart.
 */
@Component({
  selector: 'gadia-network-stations',
  imports: [AeButton, AeLine, AeLines, AeLineText, AeSearchField],
  template: `
    @if (network().stations.length) {
      <ul aeLines aria-label="Arrêts choisis">
        @for (station of network().stations; track station.id) {
          <li aeLine>
            <p aeLineText class="ae-ui ae-strong">{{ station.name }}</p>
            <button
              aeButton
              size="sm"
              [disabled]="disabled()"
              (click)="remove(station.id)"
            >
              Retirer<span class="ae-sr">&nbsp;{{ station.name }}</span>
            </button>
          </li>
        }
      </ul>
    }
    @if (canAdd()) {
      <ae-search-field
        class="max-w-md"
        placeholder="Chercher un arrêt"
        [label]="'Chercher un arrêt de ' + network().name"
        [value]="search.text()"
        (valueChange)="search.type($event ?? '')"
      />
      @if (results(); as stations) {
        <ul aeLines aria-label="Arrêts trouvés">
          @for (station of stations; track station.id) {
            <li aeLine>
              <div aeLineText>
                <p class="ae-ui ae-strong">{{ station.name }}</p>
                <a
                  class="ae-small"
                  target="_blank"
                  rel="noopener noreferrer"
                  [href]="mapOf(station)"
                  >Voir sur la carte<span class="ae-sr"
                    >&nbsp;: {{ station.name }}</span
                  ></a
                >
              </div>
              <button
                aeButton
                size="sm"
                [disabled]="disabled()"
                (click)="add(station.id)"
              >
                Ajouter<span class="ae-sr">&nbsp;{{ station.name }}</span>
              </button>
            </li>
          } @empty {
            <li class="ae-ui ae-muted">Aucun autre arrêt à ce nom.</li>
          }
        </ul>
      }
    }
  `,
  host: { class: 'flex flex-col gap-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkStations {
  private readonly api = inject(ApiClient);
  readonly network = input.required<Network>();
  readonly canAdd = input(true);
  readonly disabled = input(false);
  readonly chosen = output<string[]>();
  readonly failed = output<string>();

  protected readonly search = new TypedSearch<Station>(
    (search) =>
      this.api
        .call('transit.stations', {
          params: { id: this.network().id },
          query: { search },
        })
        .pipe(map(({ stations }) => stations)),
    (problem) => this.failed.emit(problem),
  );
  private readonly ids = computed(() =>
    this.network().stations.map(({ id }) => id),
  );
  protected readonly results = computed(
    () =>
      this.search.found()?.filter(({ id }) => !this.ids().includes(id)) ?? null,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.search.stop());
  }

  protected mapOf({ latitude, longitude }: Station) {
    const place = `${latitude}/${longitude}`;
    return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${place}`;
  }

  protected add(id: string) {
    this.search.clear();
    this.chosen.emit([...this.ids(), id]);
  }

  protected remove(id: string) {
    this.chosen.emit(this.ids().filter((one) => one !== id));
  }
}
