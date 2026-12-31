import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { AeAvatar, AeButton } from '@gadia/aether-ui';

import { ApiClient, Response } from '@core/api-client';
import { Session } from '@core/session';
import { AuthDone } from '@shared/auth-done';
import { nameOf } from '@shared/person-name';
import { SchoolContact } from '@shared/school-contact';

type Child = Response<'schedules.mine'>['schedules'][number];

/**
 * The link is made. A parent reads whom they follow: a missing child is seen at once.
 */
@Component({
  selector: 'gadia-linked',
  imports: [AeAvatar, AeButton, AuthDone, SchoolContact],
  template: `
    <gadia-auth-done />
    <p>
      La prochaine fois, ouvrez Gadia depuis {{ provider() }}. Vous n’aurez plus
      rien à saisir.
    </p>
    @if (children().length) {
      <h2 id="followed" class="ae-ui ae-strong">Vous suivez</h2>
      <ul class="flex flex-col gap-3" aria-labelledby="followed">
        @for (child of children(); track child.id) {
          <li class="flex items-center gap-3">
            <ae-avatar decorative [name]="nameOf(child)" />
            <span class="flex flex-col">
              <strong>{{ nameOf(child) }}</strong>
              <span class="ae-small ae-muted">{{ child.className }}</span>
            </span>
          </li>
        }
      </ul>
    }
    <button aeButton variant="primary" size="lg" block (click)="left.emit()">
      Continuer
    </button>
    @if (children().length) {
      <p class="ae-muted">Un enfant manque ? Appelez le secrétariat.</p>
      <gadia-school-contact />
    }
  `,
  host: { class: 'flex flex-col gap-5' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Linked {
  readonly provider = input.required<string>();
  readonly left = output<void>();
  protected readonly children = signal<Child[]>([]);
  protected readonly nameOf = nameOf;

  constructor() {
    if (!inject(Session).account()?.roles.includes('guardian')) return;
    inject(ApiClient)
      .call('schedules.mine')
      .subscribe({
        next: ({ schedules }) =>
          this.children.set(schedules.filter(({ kind }) => kind === 'pupil')),
        error: () => {},
      });
  }
}
