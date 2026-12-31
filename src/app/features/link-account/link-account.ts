import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  AeBanner,
  AeButton,
  AeField,
  AeInput,
  AeLink,
  AePassword,
  AeSkeletonRows,
  injectFocus,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { BrowserPage } from '@core/browser-page';
import { describeFailure } from '@core/error-messages';
import { ProviderExit, providerStart } from '@core/providers';
import { readReturnAddress } from '@core/return-address';
import { Session } from '@core/session';
import { AuthLayout } from '@shared/auth-layout';
import { formatClock, formatDay } from '@shared/dates';
import { SchoolContact } from '@shared/school-contact';
import { counted } from '@shared/texts';

import { Linked } from './linked';

type Pending = Response<'account_links.show_pending'>;
type Part =
  | 'loading'
  | 'form'
  | 'help'
  | 'switch'
  | 'taken'
  | 'somebody'
  | 'gone'
  | 'done';

const LOST =
  'Votre compte est peut-être déjà relié. Revenez à la connexion, puis entrez avec votre ENT.';

/**
 * First visit from a provider: the person shows once which account is theirs, with the printed code
 * or the password that they already have. Neither ever goes in an address.
 */
@Component({
  selector: 'gadia-link-account',
  imports: [
    AeBanner,
    AeButton,
    AeField,
    AeInput,
    AeLink,
    AePassword,
    AeSkeletonRows,
    AuthLayout,
    Linked,
    RouterLink,
    SchoolContact,
  ],
  templateUrl: './link-account.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkAccount {
  private readonly api = inject(ApiClient);
  private readonly page = inject(BrowserPage);
  private readonly router = inject(Router);
  private readonly exit = inject(ProviderExit);
  private readonly focus = injectFocus();
  protected readonly session = inject(Session);

  protected readonly part = signal<Part>('loading');
  protected readonly pending = signal<Pending | null>(null);
  protected readonly provider = computed(
    () => this.pending()?.provider.name ?? 'l’ENT',
  );
  protected readonly heading = computed(
    () =>
      ({
        loading: 'Reliez votre compte',
        form: 'Reliez votre compte',
        help: 'Vous n’avez pas de code ?',
        switch: 'Changer de compte',
        taken: 'Ce compte est déjà relié',
        somebody: 'Un autre compte est déjà ouvert',
        gone: 'Revenez depuis votre ENT',
        done: 'Votre compte est relié',
      })[this.part()],
  );

  protected readonly login = signal('');
  protected readonly code = signal('');
  protected readonly password = signal('');
  protected readonly secondCode = signal('');
  protected readonly isByPassword = signal(false);
  protected readonly needsSecondCode = signal(false);

  protected readonly sending = signal(false);
  protected readonly loginError = signal('');
  protected readonly proofError = signal('');
  protected readonly secondError = signal('');
  protected readonly problem = signal('');

  /** Time of the next try, after too many of them */
  protected readonly waitsUntil = signal<string | null>(null);

  /** The last answer never came: the link may be made */
  private isAnswerLost = false;

  private readonly loginField =
    viewChild<ElementRef<HTMLInputElement>>('loginField');
  private readonly codeField =
    viewChild<ElementRef<HTMLInputElement>>('codeField');
  private readonly secondField =
    viewChild<ElementRef<HTMLInputElement>>('secondField');
  private readonly passwordField = viewChild(AePassword);

  constructor() {
    this.load();
  }

  protected load() {
    this.problem.set('');
    this.api.call('account_links.show_pending').subscribe({
      next: (pending) => {
        this.pending.set(pending);
        this.part.set('form');
      },
      error: (failure: ApiFailure) => {
        if (failure.code === 'E_NO_PENDING_LINK') this.part.set('gone');
        else this.problem.set(describeFailure(failure));
      },
    });
  }

  /** The title says where the person is: it is read aloud at each change */
  protected show(part: Part) {
    this.problem.set('');
    this.part.set(part);
    this.focus('h1');
  }

  protected prove(isByPassword: boolean) {
    this.isByPassword.set(isByPassword);
    this.proofError.set('');
    this.show('form');
  }

  protected submit() {
    if (this.sending() || !this.isComplete()) return;
    this.sending.set(true);
    this.problem.set('');
    this.waitsUntil.set(null);
    const secondCode = this.secondCode().trim();
    this.session
      .link({
        login: this.login(),
        ...(this.isByPassword()
          ? { password: this.password() }
          : { code: this.code() }),
        ...(this.needsSecondCode() && { secondCode }),
      })
      .subscribe({
        next: () => {
          this.sending.set(false);
          this.show('done');
        },
        error: (failure: ApiFailure) => this.fail(failure),
      });
  }

  private isComplete() {
    const isByPassword = this.isByPassword();
    const proof = isByPassword ? this.password() : this.code().trim();
    const isMissing = isByPassword
      ? 'Indiquez votre mot de passe.'
      : 'Indiquez votre code.';
    const lacksSecond = this.needsSecondCode() && !this.secondCode().trim();
    this.loginError.set(
      this.login().trim() ? '' : 'Indiquez votre identifiant.',
    );
    this.proofError.set(proof ? '' : isMissing);
    this.secondError.set(lacksSecond ? 'Indiquez le code.' : '');
    if (this.loginError()) this.loginField()?.nativeElement.focus();
    else if (this.proofError()) this.focusProof();
    else if (lacksSecond) this.secondField()?.nativeElement.focus();
    return !this.loginError() && !this.proofError() && !lacksSecond;
  }

  private focusProof() {
    if (this.isByPassword()) this.passwordField()?.focus();
    else this.codeField()?.nativeElement.focus();
  }

  private fail(failure: ApiFailure) {
    this.sending.set(false);
    const wasLost = this.isAnswerLost;
    this.isAnswerLost = failure.kind === 'unreachable';
    if (failure.retryAfter !== null) {
      const end = Date.now() + failure.retryAfter * 1000;
      this.waitsUntil.set(formatClock(end));
      return;
    }
    switch (failure.code) {
      case 'E_WRONG_LINK_PROOF':
        this.proofError.set(wasLost ? LOST : this.describeWrong(failure));
        return this.focusProof();
      case 'E_CODE_EXPIRED':
        this.proofError.set(
          `Ce code n’est plus valable depuis le ${formatDay(failure.expiredAt!)}. Demandez-en un nouveau au secrétariat.`,
        );
        return this.focusProof();
      case 'E_SECOND_STEP_NEEDED':
        this.needsSecondCode.set(true);
        setTimeout(() => this.secondField()?.nativeElement.focus());
        return;
      case 'E_WRONG_SECOND_STEP':
        this.secondCode.set('');
        this.secondError.set(describeFailure(failure));
        this.secondField()?.nativeElement.focus();
        return;
      case 'E_IDENTITY_TAKEN':
        return this.show('taken');
      case 'E_SOMEBODY_ELSE':
        return this.show('somebody');
      case 'E_NO_PENDING_LINK':
        return this.show('gone');
      default:
        this.problem.set(describeFailure(failure));
    }
  }

  private describeWrong({ remaining }: ApiFailure) {
    const what = this.isByPassword() ? 'le mot de passe' : 'le code';
    const left = remaining
      ? ` Il vous reste ${counted(remaining, 'essai')}.`
      : '';
    return `L’identifiant et ${what} ne vont pas ensemble. Vérifiez les deux.${left}`;
  }

  /** Gadia forgets the person first: the next one on this computer must not find them */
  protected leaveProvider() {
    const address = this.pending()?.signOutUrl;
    this.sending.set(true);
    this.api.call('account_links.forget').subscribe({
      next: () => {
        if (address) {
          this.exit.leave();
          this.page.open(address);
        } else this.page.open('/connexion');
      },
      error: (failure: ApiFailure) => {
        this.sending.set(false);
        this.problem.set(describeFailure(failure));
      },
    });
  }

  /** Signing out also forgets who waits: the provider brings them back at once */
  protected signOut() {
    const pending = this.pending()!;
    this.sending.set(true);
    const next = providerStart(
      pending.provider.id,
      readReturnAddress(pending.returnTo),
    );
    this.session.signOut(next).subscribe({
      error: (failure: ApiFailure) => {
        this.sending.set(false);
        this.problem.set(describeFailure(failure));
      },
    });
  }

  protected enter() {
    void this.router.navigateByUrl(readReturnAddress(this.pending()?.returnTo));
  }
}
