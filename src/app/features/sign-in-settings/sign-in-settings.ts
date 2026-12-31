import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  AeActions,
  AeBadge,
  AeBanner,
  AeBreadcrumbs,
  AeButton,
  AeIcon,
  AeLine,
  AeLines,
  AeLineText,
  AePageHeader,
  AePageSection,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { Proof } from '@core/proof';
import { UnsavedWork } from '@core/unsaved-work';
import { formatMoment } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';

import { ProviderForm } from './provider-form';
import { Provider, Settings } from './spaces';
import { SpacesForm } from './spaces-form';
import { Instead, SwitchOff } from './switch-off';

/**
 * How people come into Gadia: the providers of the school, then which ways open each space.
 */
@Component({
  selector: 'gadia-sign-in-settings',
  imports: [
    AeActions,
    AeBadge,
    AeBanner,
    AeBreadcrumbs,
    AeButton,
    AeIcon,
    AeLine,
    AeLines,
    AeLineText,
    AePageHeader,
    AePageSection,
    AeSkeletonRows,
    PageLayout,
    ProviderForm,
    SpacesForm,
    SwitchOff,
  ],
  template: `
    <gadia-page-layout>
      <ae-page-header
        heading="Connexion"
        subtitle="Comment chacun entre dans Gadia"
      >
        <ae-breadcrumbs [items]="path" />
      </ae-page-header>
      @if (problem()) {
        <ae-banner tone="danger">
          {{ problem() }}
          @if (!settings()) {
            <button aeActions aeButton size="sm" (click)="load()">
              Réessayer
            </button>
          }
        </ae-banner>
      }
      @if (settings(); as known) {
        <ae-page-section
          heading="ENT"
          detail="Les personnes entrent dans Gadia depuis leur ENT, sans second mot de passe."
        >
          @if (known.providers.length) {
            <ul aeLines layout="roomy">
              @for (provider of known.providers; track provider.id) {
                <li aeLine>
                  <ae-icon name="plugs" />
                  <div aeLineText>
                    <p class="ae-body ae-strong">{{ provider.name }}</p>
                    <p class="ae-ui ae-muted">{{ describe(provider) }}</p>
                  </div>
                  <ae-badge
                    [tone]="provider.isActive ? 'success' : 'neutral'"
                    >{{ provider.isActive ? 'Activé' : 'Désactivé' }}</ae-badge
                  >
                  <button
                    aeButton
                    [variant]="provider.isActive ? 'quiet' : 'secondary'"
                    [loading]="switching() === provider.id"
                    [attr.aria-label]="
                      (provider.isActive ? 'Désactiver ' : 'Activer ') +
                      provider.name
                    "
                    (click)="toggle(provider)"
                  >
                    {{ provider.isActive ? 'Désactiver' : 'Activer' }}
                  </button>
                  <button
                    aeButton
                    [attr.aria-label]="'Modifier ' + provider.name"
                    (click)="edited.set(provider.id)"
                  >
                    Modifier
                  </button>
                </li>
              }
            </ul>
          }
          @if (edited() !== null) {
            @for (id of [edited()]; track id) {
              <gadia-provider-form
                [provider]="editedProvider()"
                (saved)="load($event)"
                (tried)="load()"
                (closed)="edited.set(null)"
              />
            }
          } @else {
            <div>
              <button aeButton icon="plus" (click)="edited.set('')">
                {{
                  known.providers.length
                    ? 'Ajouter un autre ENT'
                    : 'Ajouter un ENT'
                }}
              </button>
            </div>
          }
        </ae-page-section>
        <gadia-spaces-form
          [spaces]="known.spaces"
          [providers]="known.providers"
          (saved)="load()"
        />
        @if (leaving(); as provider) {
          <gadia-switch-off
            [provider]="provider"
            [spaces]="known.spaces"
            (closed)="leaving.set(null)"
            (confirmed)="switchTo(provider, false, $event)"
          />
        }
      } @else if (!problem()) {
        <ae-skeleton-rows [rows]="8" />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignInSettings {
  private readonly api = inject(ApiClient);
  private readonly proof = inject(Proof);
  private readonly toaster = inject(AeToaster);

  protected readonly path = [
    { label: 'Réglages', link: '/reglages' },
    { label: 'Connexion' },
  ];
  protected readonly settings = signal<Settings | null>(null);
  protected readonly problem = signal('');

  /** Identifier of the provider being changed, empty for a new one */
  protected readonly edited = signal<string | null>(null);
  protected readonly editedProvider = computed(
    () =>
      this.settings()?.providers.find(({ id }) => id === this.edited()) ?? null,
  );
  protected readonly leaving = signal<Provider | null>(null);
  protected readonly switching = signal<string | null>(null);

  private readonly form = viewChild(ProviderForm);
  private readonly spaces = viewChild(SpacesForm);

  constructor() {
    const work = inject(UnsavedWork);
    effect(() =>
      work.exists.set(
        Boolean(this.form()?.isChanged() || this.spaces()?.isChanged()),
      ),
    );
    inject(DestroyRef).onDestroy(() => work.exists.set(false));
    this.load();
  }

  /** Goes on with the provider that was just saved, once it is known */
  protected load(edited = this.edited()) {
    this.problem.set('');
    this.api.call('sign_in_settings.show').subscribe({
      next: (settings) => {
        this.settings.set(settings);
        this.edited.set(edited);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected describe({ lastCheck, isReadable }: Provider) {
    if (!isReadable)
      return 'Le secret ne peut plus être lu : remplacez-le pour rouvrir la connexion.';
    if (!lastCheck) return 'Jamais essayé';
    const result = lastCheck.worked ? 'réussi' : 'raté';
    return `Dernier essai ${result} le ${formatMoment(lastCheck.at)}`;
  }

  protected toggle(provider: Provider) {
    if (provider.isActive) this.leaving.set(provider);
    else this.switchTo(provider, true, []);
  }

  protected switchTo(provider: Provider, isActive: boolean, instead: Instead) {
    const { id, name, issuer, clientId } = provider;
    this.leaving.set(null);
    this.switching.set(id);
    this.problem.set('');
    const body = { name, issuer, clientId, isActive, instead };
    this.proof
      .before(
        this.api.call('sign_in_settings.change', { params: { id }, body }),
      )
      .subscribe({
        next: () => {
          const message = isActive
            ? `${name} est activé. Choisissez maintenant les espaces qu’il ouvre.`
            : `${name} est désactivé.`;
          this.toaster.show(message, { tone: 'success' });
          this.load();
        },
        error: (failure: ApiFailure) => {
          this.switching.set(null);
          this.problem.set(describeFailure(failure));
        },
        complete: () => this.switching.set(null),
      });
  }
}
