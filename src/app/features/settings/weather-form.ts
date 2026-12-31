import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import {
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
import { map } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { Proof } from '@core/proof';

import { TypedSearch } from './typed-search';

type Town = Response<'weather.search'>['towns'][number];

/**
 * Town whose weather the displays show. The key of Météo-France belongs to the server: only whoever
 * runs it can set it.
 */
@Component({
  selector: 'gadia-weather-form',
  imports: [
    AeBanner,
    AeButton,
    AeLine,
    AeLines,
    AeLineText,
    AePageSection,
    AeSearchField,
    AeSkeletonRows,
  ],
  template: `
    <ae-page-section
      heading="Météo des écrans"
      detail="La commune dont un écran peut montrer la météo."
    >
      @if (problem()) {
        <ae-banner tone="danger">{{ problem() }}</ae-banner>
      }
      @if (known(); as setting) {
        @if (!setting.hasKey) {
          <p class="ae-ui ae-muted">
            La météo n’est pas disponible sur ce serveur. Son administrateur
            peut l’activer avec la commande <code>gadia weather</code>.
          </p>
        } @else {
          @if (setting.town) {
            <div class="flex flex-wrap items-center gap-3">
              <p class="ae-ui">
                Commune choisie : <strong>{{ setting.town }}</strong>
              </p>
              <button
                aeButton
                size="sm"
                [disabled]="isSending()"
                (click)="save(null)"
              >
                Retirer
              </button>
            </div>
          }
          <ae-search-field
            class="max-w-md"
            label="Chercher une commune"
            placeholder="Chercher une commune"
            [value]="search.text()"
            (valueChange)="search.type($event ?? '')"
          />
          @if (search.found(); as towns) {
            <ul aeLines aria-label="Communes trouvées">
              @for (town of towns; track town.code) {
                <li aeLine>
                  <div aeLineText>
                    <p class="ae-ui ae-strong">{{ town.name }}</p>
                    <p class="ae-small ae-muted">
                      Département {{ town.department }}
                    </p>
                  </div>
                  <button
                    aeButton
                    size="sm"
                    [disabled]="isSending()"
                    (click)="save(town)"
                  >
                    Choisir<span class="ae-sr">&nbsp;{{ town.name }}</span>
                  </button>
                </li>
              } @empty {
                <li class="ae-ui ae-muted">Aucune commune à ce nom.</li>
              }
            </ul>
          }
        }
      } @else if (!problem()) {
        <ae-skeleton-rows [rows]="1" />
      }
    </ae-page-section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WeatherForm {
  private readonly api = inject(ApiClient);
  private readonly proof = inject(Proof);
  private readonly toaster = inject(AeToaster);

  /** Null until the first answer */
  protected readonly known = signal<Response<'weather.show'> | null>(null);
  protected readonly isSending = signal(false);
  protected readonly problem = signal('');
  protected readonly search = new TypedSearch<Town>(
    (search) =>
      this.api
        .call('weather.search', { query: { search } })
        .pipe(map(({ towns }) => towns)),
    (problem) => this.problem.set(problem),
  );

  constructor() {
    this.load();
    inject(DestroyRef).onDestroy(() => this.search.stop());
  }

  protected save(town: Town | null) {
    this.isSending.set(true);
    this.problem.set('');
    const body = { townCode: town?.code ?? null };
    this.proof.before(this.api.call('weather.update', { body })).subscribe({
      next: () => {
        this.search.clear();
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
    this.api.call('weather.show').subscribe({
      next: (known) => this.known.set(known),
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }
}
