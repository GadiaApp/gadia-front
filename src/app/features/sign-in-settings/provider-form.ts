import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeField,
  AeInput,
  AePassword,
  AeToaster,
  MessageTone,
} from '@gadia/aether-ui';
import { switchMap } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { BrowserPage } from '@core/browser-page';
import { describeFailure } from '@core/error-messages';
import { Proof } from '@core/proof';
import { formatDay } from '@shared/dates';

import { SettingsStore } from './settings-store';
import { Provider } from './spaces';

type Outcome = Response<'sign_in_settings.check'>['outcome'];

const OUTCOMES: Record<
  Outcome,
  { tone: MessageTone; heading: string; text: string }
> = {
  found: {
    tone: 'success',
    heading: 'ENT trouvé',
    text: 'Il répond et accepte l’identifiant et le secret.',
  },
  unreachable: {
    tone: 'danger',
    heading: 'Adresse inconnue',
    text: 'Rien ne répond à cette adresse. Vérifiez qu’elle commence par https:// et qu’il ne manque rien.',
  },
  wrong_answer: {
    tone: 'danger',
    heading: 'Réponse incorrecte',
    text: 'Un site répond, mais il refuse l’identifiant ou le secret, ou ce n’est pas un ENT que Gadia connaît. Copiez-les à nouveau depuis l’ENT.',
  },
};

/**
 * Address and keys of one provider, the same as long as the form is open. Its secret is never shown again: it can only be replaced.
 */
@Component({
  selector: 'gadia-provider-form',
  imports: [AeBanner, AeButton, AeField, AeInput, AePassword],
  template: `
    <form
      class="flex flex-col gap-5"
      novalidate
      (submit)="$event.preventDefault(); save()"
    >
      @if (problem()) {
        <ae-banner tone="danger">{{ problem() }}</ae-banner>
      }
      <ae-field
        label="Nom affiché"
        [help]="
          'Les familles lisent « Se connecter avec ' + (name() || '…') + ' ».'
        "
        [error]="errors().name"
      >
        <input
          #nameField
          aeInput
          maxlength="60"
          autocomplete="off"
          [value]="name()"
          (input)="name.set(nameField.value)"
        />
      </ae-field>
      <ae-field
        label="Adresse de l’ENT"
        help="Donnée par l’ENT, avec l’identifiant et le secret."
        [error]="errors().issuer"
      >
        <input
          #issuerField
          aeInput
          type="url"
          maxlength="300"
          autocomplete="off"
          spellcheck="false"
          placeholder="https://"
          [value]="issuer()"
          (input)="issuer.set(issuerField.value)"
        />
      </ae-field>
      <ae-field label="Identifiant donné par l’ENT" [error]="errors().clientId">
        <input
          #clientField
          aeInput
          maxlength="200"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          [value]="clientId()"
          (input)="clientId.set(clientField.value)"
        />
      </ae-field>
      @if (isSecretTyped()) {
        <ae-field label="Secret" [error]="errors().secret">
          <ae-password autocomplete="new-password" [(value)]="secret" />
        </ae-field>
      } @else {
        <div class="flex flex-wrap items-center gap-3">
          <p>
            <strong>Secret</strong> enregistré le
            {{ formatDay(provider()!.secretSavedAt) }}. Il n’est plus jamais
            affiché.
          </p>
          <button aeButton size="sm" (click)="isReplacing.set(true)">
            Remplacer le secret
          </button>
        </div>
      }
      @if (provider(); as one) {
        @for (address of addresses(); track address.label) {
          <div class="flex flex-wrap items-end gap-3">
            <ae-field
              class="min-w-0 flex-1 basis-[16rem]"
              [label]="address.label"
            >
              <input aeInput readonly [value]="address.url" />
            </ae-field>
            <button
              aeButton
              icon="copy"
              [attr.aria-label]="'Copier l’' + address.name"
              (click)="copy(address)"
            >
              Copier
            </button>
          </div>
        }
      } @else {
        <p class="ae-ui ae-muted">
          Les deux adresses à donner à l’ENT s’afficheront après
          l’enregistrement.
        </p>
      }
      @if (outcome(); as result) {
        <ae-banner [tone]="result.tone" [heading]="result.heading">
          {{ result.text }}
        </ae-banner>
      }
      <div class="flex flex-wrap gap-3">
        <button
          aeButton
          variant="primary"
          type="submit"
          [loading]="sending() === 'save'"
        >
          Enregistrer l’ENT
        </button>
        <button
          aeButton
          icon="plugs"
          [loading]="sending() === 'check'"
          (click)="check()"
        >
          Essayer
        </button>
        <button aeButton variant="quiet" (click)="closed.emit()">Fermer</button>
      </div>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderForm {
  private readonly api = inject(ApiClient);
  private readonly page = inject(BrowserPage);
  private readonly proof = inject(Proof);
  private readonly toaster = inject(AeToaster);
  private readonly store = inject(SettingsStore);

  /** Null for a new one */
  readonly provider = input.required<Provider | null>();

  /** The identifier of the provider that was saved */
  readonly saved = output<string>();
  readonly tried = output<void>();
  readonly closed = output<void>();

  /** A new reading of the provider keeps what was typed */
  private readonly fieldOf = (key: 'name' | 'issuer' | 'clientId') =>
    linkedSignal(() => untracked(() => this.provider()?.[key] ?? ''));
  protected readonly name = this.fieldOf('name');
  protected readonly issuer = this.fieldOf('issuer');
  protected readonly clientId = this.fieldOf('clientId');
  protected readonly secret = signal('');
  protected readonly isReplacing = signal(false);

  private readonly isMoved = computed(
    () => this.issuer().trim() !== this.provider()?.issuer,
  );

  /** A saved secret only goes to the address that it was given for */
  protected readonly isSecretTyped = computed(
    () => this.isReplacing() || this.isMoved() || !this.provider()?.isReadable,
  );
  readonly isChanged = computed(() => {
    const { name = '', issuer = '', clientId = '' } = this.provider() ?? {};
    return (
      this.name().trim() !== name ||
      this.issuer().trim() !== issuer ||
      this.clientId().trim() !== clientId ||
      this.secret() !== ''
    );
  });
  protected readonly addresses = computed(() => {
    const provider = this.provider();
    if (!provider) return [];
    return [
      { name: 'adresse de retour', url: provider.returnUrl },
      { name: 'adresse de déconnexion', url: provider.logoutUrl },
    ].map((one) => ({
      ...one,
      label: `${one.name.replace('adresse', 'Adresse')}, à donner à l’ENT`,
    }));
  });

  protected readonly errors = signal({
    name: '',
    issuer: '',
    clientId: '',
    secret: '',
  });
  protected readonly sending = signal<'save' | 'check' | null>(null);
  protected readonly problem = signal('');
  protected readonly outcome = signal<(typeof OUTCOMES)[Outcome] | null>(null);
  protected readonly formatDay = formatDay;

  protected check() {
    const id = this.provider()?.id;
    if (this.sending() || !this.isComplete(false)) return;
    const { issuer, clientId, clientSecret } = this.read();
    this.start('check');
    const body = { ...(id && { id }), issuer, clientId, ...clientSecret };
    this.proof
      .before(this.api.call('sign_in_settings.check', { body }))
      .subscribe({
        next: ({ outcome }) => {
          this.outcome.set(OUTCOMES[outcome]);
          this.tried.emit();
        },
        error: (failure: ApiFailure) => this.fail(failure),
        complete: () => this.sending.set(null),
      });
  }

  protected save() {
    if (this.sending() || !this.isComplete(true)) return;
    const { clientSecret, ...values } = this.read();
    const provider = this.provider();
    this.start('save');
    if (!provider) {
      const body = { ...values, clientSecret: this.secret().trim() };
      this.proof
        .before(this.api.call('sign_in_settings.add', { body }))
        .subscribe({
          next: ({ id }) => this.finish(id),
          error: (failure: ApiFailure) => this.fail(failure),
          complete: () => this.sending.set(null),
        });
      return;
    }
    const { id } = provider;
    const change = this.store.read().pipe(
      switchMap(({ providers }) => {
        const isActive = providers.some((one) => one.id === id && one.isActive);
        const body = { ...values, ...clientSecret, isActive };
        return this.api.call('sign_in_settings.change', {
          params: { id },
          body,
        });
      }),
    );
    this.proof.before(change).subscribe({
      next: () => this.finish(id),
      error: (failure: ApiFailure) => this.fail(failure),
      complete: () => this.sending.set(null),
    });
  }

  protected async copy({ name, url }: { name: string; url: string }) {
    const isCopied = await this.page.copy(url);
    if (isCopied)
      this.toaster.show(`L’${name} est copiée.`, { tone: 'success' });
    else
      this.toaster.show('Sélectionnez l’adresse, puis copiez-la.', {
        tone: 'warning',
      });
  }

  private read() {
    return {
      name: this.name().trim(),
      issuer: this.issuer().trim(),
      clientId: this.clientId().trim(),
      clientSecret: this.isSecretTyped()
        ? { clientSecret: this.secret().trim() }
        : {},
    };
  }

  /** A try does not need the name */
  private isComplete(needsName: boolean) {
    const isMissing = (value: string, text: string) =>
      value.trim() ? '' : text;
    const errors = {
      name: needsName ? isMissing(this.name(), 'Écrivez le nom de l’ENT.') : '',
      issuer: isMissing(this.issuer(), 'Collez l’adresse de l’ENT.'),
      clientId: isMissing(this.clientId(), 'Collez l’identifiant.'),
      secret: this.isSecretTyped()
        ? isMissing(this.secret(), 'Collez le secret.')
        : '',
    };
    this.errors.set(errors);
    return !Object.values(errors).some(Boolean);
  }

  private start(what: 'save' | 'check') {
    this.sending.set(what);
    this.problem.set('');
    this.outcome.set(null);
  }

  private finish(id: string) {
    this.secret.set('');
    this.isReplacing.set(false);
    this.toaster.show('ENT enregistré.', { tone: 'success' });
    this.saved.emit(id);
  }

  private fail(failure: ApiFailure) {
    this.sending.set(null);
    this.problem.set(describeFailure(failure));
  }
}
