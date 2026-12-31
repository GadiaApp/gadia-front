import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  AeBanner,
  AeButton,
  AeCheckbox,
  AeField,
  AeInput,
  AeLink,
  AePassword,
  AeSkeletonRows,
} from '@gadia/aether-ui';

import { ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { ProviderExit } from '@core/providers';
import { readReturnAddress } from '@core/return-address';
import { School } from '@core/school';
import { Session } from '@core/session';
import { SignInMethods } from '@core/sign-in-methods';
import { AuthLayout } from '@shared/auth-layout';

import { ClosedSpace } from './closed-space';
import { ProviderButtons } from './provider-buttons';
import { SentBack } from './sent-back';
import { describeProblem } from './sign-in-problems';

@Component({
  selector: 'gadia-sign-in',
  imports: [
    AeBanner,
    AeButton,
    AeCheckbox,
    AeField,
    AeInput,
    AeLink,
    AePassword,
    AeSkeletonRows,
    AuthLayout,
    ClosedSpace,
    ProviderButtons,
    ReactiveFormsModule,
    RouterLink,
    SentBack,
  ],
  templateUrl: './sign-in.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignIn {
  protected readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly school = inject(School);

  readonly returnAddress = input<string | undefined>(undefined, {
    alias: 'retour',
  });

  /** Why the API sends the person back from a provider */
  readonly sentBack = input<string | undefined>(undefined, {
    alias: 'probleme',
  });

  readonly expired = input<string | undefined>(undefined, {
    alias: 'expire',
  });

  protected readonly form = new FormGroup({
    login: new FormControl('', { nonNullable: true }),
    password: new FormControl('', { nonNullable: true }),
    isShared: new FormControl(false, { nonNullable: true }),
  });
  protected readonly sending = signal(false);
  protected readonly problem = signal('');
  protected readonly loginError = signal('');
  protected readonly passwordError = signal('');

  private readonly login = viewChild<ElementRef<HTMLInputElement>>('login');
  private readonly password = viewChild(AePassword);

  private readonly methods = inject(SignInMethods);
  protected readonly target = computed(() =>
    readReturnAddress(this.returnAddress()),
  );
  protected readonly isKnown = computed(() => this.methods.current() !== null);
  protected readonly providers = computed(
    () => this.methods.current()?.providers ?? [],
  );
  private readonly isGadiaOpen = computed(
    () => this.methods.current()?.isGadiaOpen !== false,
  );
  protected readonly outside = computed(() => {
    const [first, ...others] = this.providers();
    const provider = first && !others.length ? first.name : undefined;
    const isGadiaOpen = this.isGadiaOpen();
    return describeProblem(this.sentBack(), { provider, isGadiaOpen });
  });

  /** After a silence of the provider, the Gadia account comes first */
  protected readonly isGadiaFirst = computed(
    () => this.sentBack() === 'ent-injoignable' && this.isGadiaOpen(),
  );
  private readonly isFormAsked = signal(false);
  protected readonly isFormShown = computed(
    () =>
      this.isFormAsked() || this.isGadiaOpen() || this.providers().length === 0,
  );

  /** Provider where the person has just gone to sign out too */
  protected readonly left = inject(ProviderExit).takeLeft();

  /** Whoever signs in on this page goes on, whatever its address still says */
  private readonly wasOpen = this.session.step() !== null;
  protected readonly isSentBack = computed(() => {
    const code = this.sentBack();
    if (!this.wasOpen || !describeProblem(code)) return false;
    return this.session.step() !== 'closed' || code === 'ent-autre-compte';
  });

  constructor() {
    this.methods.load();
  }

  protected showForm() {
    this.isFormAsked.set(true);
    setTimeout(() => this.login()?.nativeElement.focus());
  }

  protected submit() {
    if (this.sending() || !this.isComplete()) return;
    this.sending.set(true);
    this.problem.set('');
    this.session.signIn(this.form.getRawValue()).subscribe({
      next: () => this.router.navigateByUrl(this.target()),
      error: (failure: ApiFailure) => this.fail(failure),
    });
  }

  private isComplete() {
    const { login, password } = this.form.getRawValue();
    this.loginError.set(login.trim() ? '' : 'Indiquez votre identifiant.');
    this.passwordError.set(password ? '' : 'Indiquez votre mot de passe.');
    if (this.loginError()) this.login()?.nativeElement.focus();
    else if (this.passwordError()) this.password()?.focus();
    return !this.loginError() && !this.passwordError();
  }

  /** After a cut, what was typed is still good */
  private fail(failure: ApiFailure) {
    this.sending.set(false);
    this.problem.set(describeFailure(failure));
    if (failure.kind === 'unreachable') return;
    this.form.controls.password.reset();
    this.password()?.focus();
  }
}
