import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { AePaper, AePaperFacts } from '@gadia/aether-ui';

import { BRAND } from '@core/brand';
import { Sheet } from '@core/code-sheets';
import { School } from '@core/school';
import { SignInMethods } from '@core/sign-in-methods';
import { nameOf } from '@shared/person-name';

/**
 * What is given to one person: a page of paper, folded or put in an envelope.
 */
@Component({
  selector: 'gadia-code-sheet',
  imports: [AePaperFacts],
  template: `
    @if (sheet(); as one) {
      <p class="text-content-muted">{{ school() }}</p>
      <h2 class="font-display text-heading font-bold">
        {{ nameOf(one) }}
      </h2>
      @if (one.classes.length) {
        <p>{{ one.classes.join(', ') }}</p>
      }
      <p>Voici de quoi ouvrir votre compte {{ brand }}.</p>
      <dl aePaperFacts>
        <dt>Adresse</dt>
        <dd>{{ address }}</dd>
        <dt>Identifiant</dt>
        <dd>
          <code>{{ one.login }}</code>
        </dd>
        <dt>Code</dt>
        <dd>
          <code class="text-heading">{{ one.code }}</code>
        </dd>
      </dl>
      @if (providers(); as names) {
        <h3 class="font-bold">Avec {{ names }}</h3>
        <ol class="flex list-decimal flex-col gap-2 pl-5">
          <li>Connectez-vous à {{ names }}, puis ouvrez {{ brand }}.</li>
          <li>
            Recopiez l’identifiant et le code. Vous le ferez une seule fois.
          </li>
        </ol>
      }
      @if (isGadiaOpen()) {
        @if (providers(); as names) {
          <h3 class="font-bold">Sans {{ names }}</h3>
        }
        <ol class="flex list-decimal flex-col gap-2 pl-5">
          <li>
            Ouvrez l’adresse ci-dessus, puis choisissez « Activer votre compte
            ».
          </li>
          <li>Recopiez l’identifiant et le code.</li>
          <li>Choisissez votre mot de passe. Ne le donnez à personne.</li>
        </ol>
      }
      <p>
        Ce code sert une seule fois, dans les 60 jours. S’il est perdu ou
        expiré, demandez-en un autre à l’établissement.
      </p>
    }
  `,
  hostDirectives: [AePaper],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CodeSheet {
  readonly sheet = input.required<Sheet>();
  private readonly identity = inject(School).identity;
  protected readonly school = computed(
    () => this.identity()?.name ?? BRAND.name,
  );
  private readonly methods = inject(SignInMethods).current;
  protected readonly providers = computed(() => {
    const names = this.methods()?.providers.map(({ name }) => name) ?? [];
    return names.length
      ? new Intl.ListFormat('fr', { type: 'disjunction' }).format(names)
      : '';
  });
  protected readonly isGadiaOpen = computed(
    () => this.methods()?.isGadiaOpen !== false || !this.providers(),
  );
  protected readonly brand = BRAND.name;
  protected readonly address = location.origin;
  protected readonly nameOf = nameOf;
}
