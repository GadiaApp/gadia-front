import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeField,
  AeFooter,
  AeHoldButton,
  AeInput,
  AeModal,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import {
  AeAlertCard,
  AeAlertScreen,
  AeDeliveryReport,
  AeDisplayPreview,
} from '@gadia/aether-ui/displays';
import { Subscription } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { formatMoment } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';
import { counted } from '@shared/texts';

import {
  AlertModel,
  describeDelivery,
  describeReachOf,
  listReach,
  listUnreached,
} from './alert-texts';

type State = Response<'alerts.index'>;

const USUAL_WAIT_MS = 30_000;
const RUNNING_WAIT_MS = 3_000;
const WORD = 'ALERTE';

/**
 * Starts an alert on the displays in two gestures, follows it, gives its place to another one,
 * and ends it.
 */
@Component({
  selector: 'gadia-alerts',
  imports: [
    AeActions,
    AeAlertCard,
    AeAlertScreen,
    AeBanner,
    AeButton,
    AeDeliveryReport,
    AeDisplayPreview,
    AeField,
    AeFooter,
    AeHoldButton,
    AeInput,
    AeModal,
    AeSkeletonRows,
    NgTemplateOutlet,
    PageLayout,
    RouterLink,
  ],
  templateUrl: './alerts.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Alerts {
  private readonly api = inject(ApiClient);
  private readonly abilities = inject(Abilities);
  private readonly toaster = inject(AeToaster);
  protected readonly change = injectChange();

  protected readonly canEnd = computed(() => this.abilities.can('alert.end'));
  protected readonly canManage = computed(() =>
    this.abilities.can('alert.manage'),
  );

  /** Null until the first answer */
  protected readonly state = signal<State | null>(null);
  protected readonly problem = signal('');
  protected readonly ready = signal<AlertModel | null>(null);
  protected readonly isTyping = signal(false);
  protected readonly typed = signal('');
  protected readonly isEnding = signal(false);

  protected readonly models = computed(() =>
    (this.state()?.models ?? []).filter(({ kind }) => kind !== 'over'),
  );
  protected readonly running = computed(() => this.state()?.running ?? null);
  /** Those that can take the place of the running one: never itself, nor a drill for a real one */
  protected readonly nextModels = computed(() => {
    const running = this.running();
    return this.models().filter(
      ({ kind, name }) =>
        !(kind === running?.kind && name === running.name) && kind !== 'drill',
    );
  });
  /** Displays of an alert that starts now: also those that show the running one */
  protected readonly reachOf = (model: AlertModel) =>
    listReach(model, this.running());
  protected readonly unreached = computed(() => {
    const [running, state] = [this.running(), this.state()];
    return running && state ? listUnreached(running, state.displays) : [];
  });
  protected readonly others = computed(() => {
    const state = this.state();
    const left =
      (state?.displays.length ?? 0) -
      (state?.running?.deliveries.length ?? 0) -
      (state?.running?.keepingIds.length ?? 0);
    if (left < 1) return '';
    return left > 1
      ? `${left} autres écrans ne montrent rien de spécial.`
      : 'Un autre écran ne montre rien de spécial.';
  });

  protected readonly word = WORD;
  protected readonly counted = counted;
  protected readonly formatMoment = formatMoment;
  protected readonly describeDelivery = describeDelivery;
  protected readonly describeReachOf = (model: AlertModel) =>
    describeReachOf(
      { displayIds: this.reachOf(model) },
      this.state()?.displays ?? [],
    );

  /** The alert that the person saw while preparing the next one */
  private replaced: string | null = null;
  private pending = Subscription.EMPTY;
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    this.load();
    inject(DestroyRef).onDestroy(() => {
      this.pending.unsubscribe();
      clearTimeout(this.timer);
    });
  }

  /** Read again and again: somebody else can start or end an alert */
  protected load() {
    this.pending.unsubscribe();
    clearTimeout(this.timer);
    this.pending = this.api.call('alerts.index').subscribe({
      next: (state) => {
        this.problem.set('');
        this.state.set(state);
        if (state.running && state.running.id !== this.replaced)
          this.ready.set(null);
        this.wait(state.running ? RUNNING_WAIT_MS : USUAL_WAIT_MS);
      },
      error: (failure: ApiFailure) => {
        this.problem.set(describeFailure(failure));
        this.wait(RUNNING_WAIT_MS);
      },
    });
  }

  private wait(length: number) {
    this.timer = setTimeout(() => this.load(), length);
  }

  protected prepare(model: AlertModel) {
    this.change.problem.set('');
    this.typed.set('');
    this.isTyping.set(false);
    this.replaced = this.running()?.id ?? null;
    this.ready.set(model);
  }

  protected start() {
    const model = this.ready();
    if (!model) return;
    const body = { modelId: model.id, replaces: this.replaced };
    this.change.send(this.api.call('alerts.start', { body }), () => {
      this.ready.set(null);
      this.load();
    });
  }

  protected startTyped() {
    if (this.typed().trim().toUpperCase() === WORD) this.start();
  }

  protected end() {
    const params = { id: this.running()!.id };
    this.change.send(this.api.call('alerts.end', { params }), () => {
      this.isEnding.set(false);
      this.toaster.show(
        'Alerte terminée. Les écrans reprennent bientôt leur page.',
        { tone: 'success' },
      );
      this.load();
    });
  }
}
