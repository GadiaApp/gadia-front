import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AeBanner,
  AeButton,
  AeCodeInput,
  AeField,
  AeInput,
  AeModal,
  AePassword,
  AeLink,
} from '@gadia/aether-ui';

import { ApiFailure } from '@core/api-client';
import { describeFailure, WRONG_BACKUP_CODE } from '@core/error-messages';
import { Proof } from '@core/proof';

const BODIES = {
  code: (code: string) => ({ code }),
  password: (password: string) => ({ password }),
  printed_code: (printedCode: string) => ({ printedCode }),
};

/**
 * Window of Proof: a code for those who have a second step, the password for the others, or a new
 * printed code for those who have none.
 */
@Component({
  selector: 'gadia-proof-dialog',
  imports: [
    AeBanner,
    AeButton,
    AeCodeInput,
    AeField,
    AeInput,
    AeLink,
    AeModal,
    AePassword,
    FormsModule,
  ],
  template: `
    <ae-modal
      heading="Confirmez que c’est vous"
      [open]="proof.needs() !== null"
      (openChange)="$event || proof.giveUp()"
    >
      @if (proof.needs(); as needs) {
        <form class="flex flex-col gap-5" novalidate (ngSubmit)="submit()">
          <p>Cette action est protégée.</p>
          @if (problem()) {
            <ae-banner tone="danger">{{ problem() }}</ae-banner>
          }
          @if (needs === 'password') {
            <ae-field label="Votre mot de passe" [error]="error()">
              <ae-password
                name="proof"
                autocomplete="current-password"
                [ngModel]="typed()"
                (ngModelChange)="typed.set($event)"
              />
            </ae-field>
          } @else if (needs === 'printed_code') {
            <p>
              Vous n’avez pas de mot de passe Gadia. Demandez un nouveau code au
              secrétariat, puis recopiez-le ici.
            </p>
            <ae-field label="Code imprimé" [error]="error()">
              <input
                #printed
                aeInput
                name="proof"
                type="text"
                autocomplete="off"
                autocapitalize="characters"
                autocorrect="off"
                spellcheck="false"
                [ngModel]="typed()"
                (ngModelChange)="typed.set($event)"
              />
            </ae-field>
          } @else {
            <ae-field
              [label]="isBackup() ? 'Code de secours' : 'Code à 6 chiffres'"
              [error]="error()"
            >
              <ae-code-input
                [kind]="isBackup() ? 'letters' : 'digits'"
                [length]="isBackup() ? 10 : 6"
                [(value)]="typed"
              />
            </ae-field>
            <p>
              <button aeLink (click)="swap()">
                {{
                  isBackup()
                    ? 'Utiliser l’application'
                    : 'Utiliser un code de secours'
                }}
              </button>
            </p>
          }
          <div class="flex flex-wrap justify-end gap-3">
            <button aeButton type="button" (click)="proof.giveUp()">
              Annuler
            </button>
            <button
              aeButton
              variant="primary"
              type="submit"
              [loading]="sending()"
            >
              Confirmer
            </button>
          </div>
        </form>
      }
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProofDialog {
  protected readonly proof = inject(Proof);
  protected readonly typed = signal('');
  protected readonly isBackup = signal(false);
  protected readonly sending = signal(false);
  protected readonly error = signal('');
  protected readonly problem = signal('');

  private readonly code = viewChild(AeCodeInput);
  private readonly password = viewChild(AePassword);
  private readonly printed = viewChild<ElementRef<HTMLInputElement>>('printed');
  private readonly field = computed(
    () => this.code() ?? this.password() ?? this.printed()?.nativeElement,
  );

  constructor() {
    effect(() => {
      this.proof.needs();
      untracked(() => this.clear());
      this.isBackup.set(false);
    });
    effect(() => this.field()?.focus());
  }

  protected swap() {
    this.isBackup.update((isBackup) => !isBackup);
    this.clear();
    this.field()?.focus();
  }

  protected submit() {
    if (this.sending()) return;
    const typed = this.typed();
    const needs = this.proof.needs();
    this.problem.set('');
    this.error.set(typed ? '' : 'Remplissez ce champ.');
    if (!typed) {
      this.field()?.focus();
      return;
    }
    this.sending.set(true);
    const body = BODIES[needs ?? 'code'](typed);
    this.proof.give(body).subscribe({
      next: () => this.sending.set(false),
      error: (failure: ApiFailure) => this.fail(failure, needs === 'password'),
    });
  }

  private fail(failure: ApiFailure, isPassword: boolean) {
    this.sending.set(false);
    if (failure.kind === 'refused') this.clear();
    if (failure.code === 'E_WRONG_CREDENTIALS' && isPassword)
      this.error.set('Ce mot de passe est incorrect.');
    else if (failure.code === 'E_WRONG_CODE')
      this.error.set('Ce code est incorrect, a déjà servi ou a expiré.');
    else if (failure.code === 'E_WRONG_SECOND_STEP')
      this.error.set(
        this.isBackup() ? WRONG_BACKUP_CODE : describeFailure(failure),
      );
    else this.problem.set(describeFailure(failure));
    this.field()?.focus();
    if (failure.kind === 'unreachable') this.code()?.selectAll();
  }

  private clear() {
    this.code()?.value.set('');
    this.typed.set('');
    this.error.set('');
    this.problem.set('');
  }
}
