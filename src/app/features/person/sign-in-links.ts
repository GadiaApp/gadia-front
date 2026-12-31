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
  AeToaster,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { Proof } from '@core/proof';
import { formatMoment } from '@shared/dates';
import { nameOf } from '@shared/person-name';
import { ofName } from '@shared/texts';

type Shown = Response<'people.show'>;
type Link = NonNullable<Shown['ways']>['links'][number];

/**
 * Links of a person with the providers of the school. Removing one is for an account that somebody
 * else opens: everything that could bring them back ends with it.
 */
@Component({
  selector: 'gadia-sign-in-links',
  imports: [
    AeBanner,
    AeButton,
    AeFooter,
    AeIcon,
    AeLine,
    AeLines,
    AeLineText,
    AeModal,
  ],
  template: `
    @if (problem()) {
      <ae-banner tone="danger">{{ problem() }}</ae-banner>
    }
    @if (person().ways; as ways) {
      @if (ways.links.length || ways.lastUnlinked) {
        <ul aeLines layout="roomy" aria-label="Liens avec l’ENT">
          @for (link of ways.links; track link.id) {
            <li aeLine>
              <ae-icon name="link" />
              <div aeLineText>
                <p class="ae-body ae-strong">{{ link.provider }}</p>
                <p class="ae-ui ae-muted">
                  Relié le {{ formatMoment(link.linkedAt) }}
                </p>
              </div>
              @if (!person().blocked.account) {
                <button
                  aeButton
                  [loading]="isRemoving()"
                  (click)="asked.set(link)"
                >
                  Retirer le lien
                </button>
              }
            </li>
          } @empty {
            <li aeLine>
              <ae-icon name="link" />
              <div aeLineText>
                <p class="ae-body ae-strong">Aucun lien avec l’ENT</p>
                <p class="ae-ui ae-muted">{{ lastRemoval() }}</p>
              </div>
            </li>
          }
        </ul>
        @if (ways.links.length && !person().blocked.account) {
          <ae-banner heading="Deux actions différentes">
            « Créer un nouveau code » ne retire pas le lien : la personne
            continue d’entrer par l’ENT. « Retirer le lien » sert si quelqu’un
            d’autre se sert du compte.
          </ae-banner>
        }
      }
    }
    <ae-modal
      [heading]="'Retirer le lien ' + ofPerson() + ' ?'"
      [open]="asked() !== null"
      (openChange)="$event || asked.set(null)"
    >
      <p>
        Cette personne n’entrera plus par {{ asked()?.provider }}, sur aucun
        appareil. Son mot de passe et son adresse de récupération, s’ils
        existent, sont effacés. Ses sessions ouvertes se ferment tout de suite.
      </p>
      <p>
        Pour entrer de nouveau, elle aura besoin d’un nouveau code.
        <strong>Vérifiez son identité avant de le lui donner.</strong>
      </p>
      <ng-container aeFooter>
        <button aeButton (click)="asked.set(null)">Garder le lien</button>
        <button aeButton variant="danger" (click)="remove()">
          Retirer le lien
        </button>
      </ng-container>
    </ae-modal>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignInLinks {
  private readonly api = inject(ApiClient);
  private readonly proof = inject(Proof);
  private readonly toaster = inject(AeToaster);

  readonly person = input.required<Shown>();
  readonly changed = output<void>();

  protected readonly asked = signal<Link | null>(null);
  protected readonly isRemoving = signal(false);
  protected readonly problem = signal('');
  protected readonly formatMoment = formatMoment;
  protected readonly ofPerson = computed(() => ofName(nameOf(this.person())));
  protected readonly lastRemoval = computed(() => {
    const last = this.person().ways?.lastUnlinked;
    if (!last) return '';
    const by = last.by ? ` par ${nameOf(last.by)}` : '';
    return `Retiré le ${formatMoment(last.at)}${by}`;
  });

  protected remove() {
    const linkId = this.asked()!.id;
    this.asked.set(null);
    this.isRemoving.set(true);
    this.problem.set('');
    const params = { id: this.person().id, linkId };
    this.proof
      .before(this.api.call('accounts.remove_link', { params }))
      .subscribe({
        next: () => {
          this.toaster.show('Lien retiré.', { tone: 'success' });
          this.changed.emit();
        },
        error: (failure: ApiFailure) => {
          this.isRemoving.set(false);
          if (failure.code !== 'E_LINK_NOT_FOUND')
            this.problem.set(describeFailure(failure));
          this.changed.emit();
        },
        complete: () => this.isRemoving.set(false),
      });
  }
}
