import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeFooter,
  AeIcon,
  AeLine,
  AeLines,
  AeLineText,
  AeModal,
  AePageSection,
  AeToaster,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { BrowserPage } from '@core/browser-page';
import { describeFailure } from '@core/error-messages';
import { Proof } from '@core/proof';
import { providerStart } from '@core/providers';
import { Session } from '@core/session';
import { formatDay } from '@shared/dates';
import { SPACE_NAMES } from '@shared/roles';
import { listed } from '@shared/texts';

export type Ways = Response<'account_links.index'>;
type Link = Ways['links'][number];

/**
 * How the person comes in: their links with the providers of the school, and their Gadia account.
 * Nothing shows in a school that has no provider.
 */
@Component({
  selector: 'gadia-sign-in-ways',
  imports: [
    AeBanner,
    AeButton,
    AeFooter,
    AeIcon,
    AeLine,
    AeLines,
    AeLineText,
    AeModal,
    AePageSection,
  ],
  template: `
    @if (isShown()) {
      <ae-page-section
        heading="Se connecter"
        [detail]="
          ways().hasPassword || ways().canHavePassword
            ? 'Les façons d’entrer dans Gadia.'
            : 'Votre établissement ouvre votre espace seulement avec l’ENT.'
        "
      >
        @if (problem()) {
          <ae-banner tone="danger">{{ problem() }}</ae-banner>
        }
        <ul aeLines layout="roomy">
          @for (link of ways().links; track link.id) {
            <li aeLine>
              <ae-icon name="link" />
              <div aeLineText>
                <p class="ae-body ae-strong">{{ link.provider }}</p>
                <p class="ae-ui ae-muted">{{ describe(link) }}</p>
              </div>
              <button
                aeButton
                [attr.aria-label]="
                  'Retirer ' +
                  link.provider +
                  ', relié le ' +
                  formatDay(link.linkedAt)
                "
                (click)="ask(link)"
              >
                Retirer
              </button>
            </li>
          }
          @for (provider of missing(); track provider.id) {
            <li aeLine>
              <ae-icon name="plugs" />
              <div aeLineText>
                <p class="ae-body ae-strong">{{ provider.name }}</p>
                <p class="ae-ui ae-muted">Pas encore relié.</p>
              </div>
              <button aeButton (click)="link(provider.id)">
                Relier {{ provider.name }}
              </button>
            </li>
          }
          @if (ways().hasPassword || ways().canHavePassword) {
            <li aeLine>
              <ae-icon name="key" />
              <div aeLineText>
                <p class="ae-body ae-strong">Compte Gadia</p>
                <p class="ae-ui ae-muted">
                  Identifiant : {{ session.account()?.login }}.
                  @if (!ways().hasPassword) {
                    Vous n’avez pas de mot de passe Gadia.
                  }
                </p>
              </div>
              @if (!ways().hasPassword) {
                <button aeButton (click)="isCreating.set(true)">
                  Créer un mot de passe Gadia
                </button>
              }
            </li>
          }
        </ul>
        @if (ways().links.length) {
          <div class="flex flex-col items-start gap-3">
            <p class="ae-ui ae-muted">
              Vous avez un autre compte dans l’ENT, par exemple un comme
              professeur et un comme parent ?
            </p>
            <button aeButton icon="plus" (click)="isAdding.set(true)">
              Ajouter un second lien
            </button>
          </div>
        }
      </ae-page-section>
      <ae-modal
        [heading]="'Retirer ' + (removed()?.provider ?? '') + ' ?'"
        [open]="removed() !== null"
        (openChange)="$event || removed.set(null)"
      >
        <p>{{ consequence() }}</p>
        <p>
          Si vous êtes entré par ce lien aujourd’hui, vous serez déconnecté.
        </p>
        <ng-container aeFooter>
          <button aeButton (click)="removed.set(null)">Garder le lien</button>
          <button aeButton variant="danger" (click)="remove()">
            Retirer le lien
          </button>
        </ng-container>
      </ae-modal>
      <ae-modal heading="Ajouter un second lien" [(open)]="isAdding">
        <ol class="flex list-decimal flex-col gap-2 pl-5">
          <li>
            Déconnectez-vous de Gadia, puis de l’ENT quand Gadia le propose.
          </li>
          <li>
            Entrez dans l’ENT avec votre <strong>autre</strong> compte, puis
            ouvrez Gadia.
          </li>
          <li>
            @if (ways().hasPassword) {
              Donnez votre identifiant et votre mot de passe Gadia. Un code
              imprimé marche aussi, mais il annule ce mot de passe.
            } @else {
              Donnez votre identifiant Gadia et un nouveau code imprimé, à
              demander au secrétariat.
            }
            Les deux comptes ouvriront le même compte Gadia.
          </li>
        </ol>
        <ae-banner tone="warning">
          N’ajoutez jamais le compte de quelqu’un d’autre : cette personne
          verrait tout ce que vous voyez.
        </ae-banner>
        <ng-container aeFooter>
          <button aeButton (click)="isAdding.set(false)">Fermer</button>
          <button
            aeButton
            variant="primary"
            [loading]="isLeaving()"
            (click)="leave()"
          >
            Se déconnecter
          </button>
        </ng-container>
      </ae-modal>
      <ae-modal heading="Créer un mot de passe Gadia" [(open)]="isCreating">
        <p>
          Il vous faut un code imprimé : demandez-le au secrétariat. Gadia va
          vous déconnecter, puis vous demander ce code et votre mot de passe.
        </p>
        <ng-container aeFooter>
          <button aeButton (click)="isCreating.set(false)">Annuler</button>
          <button
            aeButton
            variant="primary"
            [loading]="isLeaving()"
            (click)="leave('/activation')"
          >
            J’ai un code, continuer
          </button>
        </ng-container>
      </ae-modal>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignInWays {
  private readonly api = inject(ApiClient);
  private readonly page = inject(BrowserPage);
  private readonly proof = inject(Proof);
  private readonly toaster = inject(AeToaster);
  protected readonly session = inject(Session);

  readonly ways = input.required<Ways>();
  readonly changed = output<void>();

  protected readonly missing = computed(() =>
    this.ways().links.length ? [] : this.ways().providers,
  );
  protected readonly isShown = computed(
    () =>
      this.ways().links.length > 0 ||
      !this.ways().hasPassword ||
      this.missing().length > 0,
  );
  protected readonly removed = signal<Link | null>(null);
  protected readonly isAdding = signal(false);
  protected readonly isCreating = signal(false);
  protected readonly isLeaving = signal(false);
  protected readonly problem = signal('');
  protected readonly formatDay = formatDay;

  protected readonly consequence = computed(() => {
    const { links, hasPassword } = this.ways();
    const name = this.removed()?.provider;
    if (hasPassword)
      return `Vous n’entrerez plus dans Gadia avec ce compte ${name}. Votre mot de passe Gadia marche toujours.`;
    return links.length > 1
      ? `Vous n’entrerez plus dans Gadia avec ce compte ${name}. L’autre lien reste.`
      : 'Vous n’aurez plus aucun moyen d’entrer dans Gadia. Il vous faudra un nouveau code, à demander au secrétariat.';
  });

  protected describe({ linkedAt, opens }: Link) {
    const names = opens.map((role) => SPACE_NAMES[role]);
    const spaces = names.length > 1 ? 'les espaces' : 'l’espace';
    const what = names.length ? ` Ouvre ${spaces} ${listed(names)}.` : '';
    return `Relié le ${formatDay(linkedAt)}.${what}`;
  }

  protected link(id: string) {
    this.page.open(providerStart(id, '/compte'));
  }

  protected ask(link: Link) {
    this.problem.set('');
    this.removed.set(link);
  }

  protected remove() {
    const { id } = this.removed()!;
    this.removed.set(null);
    const change = this.api.call('account_links.remove', { params: { id } });
    this.proof.before(change).subscribe({
      next: () => {
        this.toaster.show('Lien retiré.', { tone: 'success' });
        this.changed.emit();
      },
      error: (failure: ApiFailure) => {
        if (failure.code === 'E_LINK_NOT_FOUND') this.changed.emit();
        else this.problem.set(describeFailure(failure));
      },
    });
  }

  protected leave(next?: string) {
    this.isLeaving.set(true);
    this.session.signOut(next).subscribe({
      error: (failure: ApiFailure) => {
        this.isLeaving.set(false);
        this.isAdding.set(false);
        this.isCreating.set(false);
        this.problem.set(describeFailure(failure));
      },
    });
  }
}
