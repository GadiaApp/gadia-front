import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  AeActions,
  AeBadge,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeSectionHeader,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import { AeDeviceRow } from '@gadia/aether-ui/displays';
import { forkJoin, of, Subscription } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { PageLayout } from '@shared/page-layout';
import { counted } from '@shared/texts';

import {
  describeDisplay,
  describeLastSeen,
  describeMessage,
  Display,
  Message,
} from './display-names';
import { LinkForm } from './link-form';
import { MessageForm } from './message-form';

const STATES: Record<
  Message['state'],
  { text: string; tone: 'success' | 'info' | 'neutral' }
> = {
  current: { text: 'Affiché', tone: 'success' },
  upcoming: { text: 'À venir', tone: 'info' },
  over: { text: 'Terminé', tone: 'neutral' },
};

const POWER_DONE = {
  on: 'C’est demandé. Les écrans s’allument dans la minute, jusqu’à minuit.',
  off: 'C’est demandé. Les écrans s’éteignent dans la minute, jusqu’à minuit.',
  auto: 'Les écrans suivent de nouveau leurs horaires.',
};

/**
 * The information displays of the school, then their messages. Each part only shows to those
 * who can use it.
 */
@Component({
  selector: 'gadia-displays',
  imports: [
    AeActions,
    AeBadge,
    AeBanner,
    AeButton,
    AeDeviceRow,
    AeEmptyState,
    AeSectionHeader,
    AeSkeletonRows,
    LinkForm,
    MessageForm,
    PageLayout,
    RouterLink,
  ],
  templateUrl: './displays.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Displays {
  private readonly api = inject(ApiClient);
  private readonly abilities = inject(Abilities);
  private readonly toaster = inject(AeToaster);
  private readonly router = inject(Router);
  protected readonly change = injectChange();

  protected readonly canManage = computed(() =>
    this.abilities.can('display.manage'),
  );
  protected readonly canWrite = computed(() =>
    this.abilities.can('display.write'),
  );
  protected readonly canAlert = computed(() =>
    this.abilities.can('alert.start'),
  );
  protected readonly canSetAlerts = computed(() =>
    this.abilities.can('alert.manage'),
  );

  /** Null until the first answer */
  protected readonly displays = signal<Display[] | null>(null);
  protected readonly written =
    signal<Response<'display_messages.index'> | null>(null);
  protected readonly isLoaded = signal(false);
  protected readonly problem = signal('');
  protected readonly task = signal<'link' | 'message' | null>(null);
  protected readonly showsOver = signal(false);

  protected readonly summary = computed(() => {
    const all = this.displays();
    if (!all?.length) return '';
    const offline = all.filter(({ isOnline }) => !isOnline).length;
    return `${counted(all.length, 'écran')}${offline ? `, dont ${offline} hors ligne` : ''}`;
  });
  protected readonly onCount = computed(
    () => this.displays()?.filter(({ power }) => !power.isOff).length ?? 0,
  );
  protected readonly messages = computed(() =>
    (this.written()?.messages ?? []).filter(
      ({ state }) => this.showsOver() || state !== 'over',
    ),
  );
  protected readonly overCount = computed(
    () =>
      this.written()?.messages.filter(({ state }) => state === 'over').length ??
      0,
  );

  protected readonly states = STATES;
  protected readonly describeDisplay = describeDisplay;
  protected readonly describeLastSeen = describeLastSeen;
  protected readonly describe = (message: Message) =>
    describeMessage(message, this.written()?.displays ?? []);
  protected readonly counted = counted;

  private pending = Subscription.EMPTY;

  constructor() {
    this.load();
    inject(DestroyRef).onDestroy(() => this.pending.unsubscribe());
  }

  protected load() {
    this.pending.unsubscribe();
    this.problem.set('');
    this.pending = forkJoin({
      displays: this.canManage() ? this.api.call('displays.index') : of(null),
      written: this.canWrite()
        ? this.api.call('display_messages.index')
        : of(null),
    }).subscribe({
      next: ({ displays, written }) => {
        this.displays.set(displays);
        this.written.set(written);
        this.isLoaded.set(true);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  /** An alert shows even on a display that is off */
  protected turn(displays: Display[], power: 'on' | 'off' | 'auto') {
    const displayIds = displays.map(({ id }) => id);
    this.change.send(
      this.api.call('displays.switch', { body: { displayIds, power } }),
      () => this.finish(POWER_DONE[power]),
    );
  }

  protected compose(id: string) {
    this.toaster.show('Écran relié. Choisissez maintenant ce qu’il montre.', {
      tone: 'success',
    });
    this.router.navigate(['/ecrans', id]);
  }

  protected finish(text: string) {
    this.task.set(null);
    this.toaster.show(text, { tone: 'success' });
    this.load();
  }

  protected stop({ id }: Message) {
    this.change.send(
      this.api.call('display_messages.stop', { params: { id } }),
      () =>
        this.finish('Message arrêté. Les écrans l’enlèvent dans la minute.'),
    );
  }
}
