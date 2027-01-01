import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  AeBanner,
  AeButton,
  AeCard,
  AeIcon,
  AeLink,
  IconName,
  injectFocus,
} from '@gadia/aether-ui';

import { ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { readReturnAddress } from '@core/return-address';
import { Session } from '@core/session';
import { AuthDone } from '@shared/auth-done';
import { AuthLayout } from '@shared/auth-layout';

interface Choice {
  isPersonal: boolean;
  icon: IconName;
  label: string;
  text: string;
}

const CHOICES: Choice[] = [
  {
    isPersonal: true,
    icon: 'device-mobile',
    label: 'Oui, rester connecté',
    text: 'Vous n’aurez pas à vous reconnecter à chaque visite.',
  },
  {
    isPersonal: false,
    icon: 'desktop',
    label: 'Non, ordinateur partagé',
    text: 'La session se ferme après une heure sans activité.',
  },
];

const HEADINGS = {
  ask: 'C’est votre appareil personnel ?',
  yes: 'Cet appareil est enregistré',
  no: 'Session d’une heure',
};

/**
 * Asked once on each browser, to those who come from a provider: it does not say where the person
 * is. No answer is chosen beforehand, and closing the question is saying no.
 */
@Component({
  selector: 'gadia-personal-device',
  imports: [AeBanner, AeButton, AeCard, AeIcon, AeLink, AuthDone, AuthLayout],
  template: `
    <gadia-auth-layout [heading]="heading()">
      @if (problem()) {
        <ae-banner tone="danger">{{ problem() }}</ae-banner>
      }
      @switch (part()) {
        @case ('ask') {
          <p>Nous vous le demandons une seule fois sur cet appareil.</p>
          @for (choice of choices; track choice.label) {
            <button
              aeCard
              interactive
              type="button"
              class="w-full text-left"
              [attr.aria-busy]="sending()"
              (click)="answer(choice.isPersonal)"
            >
              <span class="flex items-center gap-4">
                <ae-icon size="lg" [name]="choice.icon" />
                <span class="flex flex-1 flex-col">
                  <strong>{{ choice.label }}</strong>
                  <span class="ae-ui ae-muted">{{ choice.text }}</span>
                </span>
                <ae-icon name="caret-right" />
              </span>
            </button>
          }
          <p class="ae-muted">
            Dans l’établissement, à la médiathèque ou chez quelqu’un d’autre,
            répondez non.
          </p>
          <p class="text-center">
            <button aeLink class="py-2" (click)="answer(false)">
              Fermer et répondre non
            </button>
          </p>
        }
        @case ('yes') {
          <gadia-auth-done />
          <p>
            Vous n’aurez pas à vous reconnecter. Si vous perdez cet appareil,
            prévenez votre établissement.
          </p>
          <button aeButton variant="primary" size="lg" block (click)="enter()">
            Entrer dans Gadia
          </button>
          <p class="text-center">
            <button aeLink class="py-2" (click)="answer(false)">
              Ce n’est pas mon appareil
            </button>
          </p>
        }
        @case ('no') {
          <gadia-auth-done icon="lock-simple" />
          <p>
            Sans activité, elle se ferme toute seule. Pensez quand même à vous
            déconnecter en partant.
          </p>
          <button aeButton variant="primary" size="lg" block (click)="enter()">
            Entrer dans Gadia
          </button>
        }
      }
    </gadia-auth-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonalDevice {
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly focus = injectFocus();

  readonly returnAddress = input<string | undefined>(undefined, {
    alias: 'retour',
  });

  protected readonly choices = CHOICES;
  protected readonly part = signal<keyof typeof HEADINGS>('ask');
  protected readonly heading = computed(() => HEADINGS[this.part()]);
  protected readonly sending = signal(false);
  protected readonly problem = signal('');

  protected answer(isPersonal: boolean) {
    if (this.sending()) return;
    this.sending.set(true);
    this.problem.set('');
    this.session.answerDevice(isPersonal).subscribe({
      next: () => {
        this.sending.set(false);
        this.part.set(isPersonal ? 'yes' : 'no');
        this.focus('h1');
      },
      error: (failure: ApiFailure) => this.fail(failure),
    });
  }

  /**
   * Ten minutes after coming in, the server no longer takes an answer. The session is then a short
   * one, unless the person had said yes.
   */
  private fail(failure: ApiFailure) {
    this.sending.set(false);
    if (failure.code !== 'E_DEVICE_TOO_LATE' || this.part() === 'yes') {
      this.problem.set(describeFailure(failure));
      return;
    }
    this.session.leaveDeviceUnknown();
    this.enter();
  }

  protected enter() {
    void this.router.navigateByUrl(readReturnAddress(this.returnAddress()));
  }
}
