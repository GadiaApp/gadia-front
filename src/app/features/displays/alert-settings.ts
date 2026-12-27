import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeBanner,
  AeButton,
  AeCard,
  AeCheckbox,
  AeCheckboxGroup,
  AeField,
  AeIconPicker,
  AeInlineQuestion,
  AeInput,
  AeSkeletonRows,
  AeToaster,
  IconName,
} from '@gadia/aether-ui';
import {
  AeAlertColorPicker,
  AeAlertScreen,
  AeDisplayPreview,
  ALERT_ICONS,
  ALERT_READABLE_LENGTH,
} from '@gadia/aether-ui/displays';
import { Subscription } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { UnsavedWork } from '@core/unsaved-work';
import { injectChange } from '@shared/change';
import { PageLayout } from '@shared/page-layout';
import { listed } from '@shared/texts';

import { AlertModel } from './alert-texts';

type State = Response<'alerts.settings'>;
type Draft = Omit<AlertModel, 'id' | 'version'> & { id: string | null };

const NEW_ALERT: Draft = {
  id: null,
  kind: 'custom',
  name: 'Nouvelle alerte',
  heading: '',
  text: null,
  icon: 'megaphone',
  color: 'purple',
  minutes: null,
  displayIds: [],
};

/**
 * Words, look and displays of each alert. What a drill and the end of an alert must keep cannot
 * be changed here.
 */
@Component({
  selector: 'gadia-alert-settings',
  imports: [
    AeAlertColorPicker,
    AeAlertScreen,
    AeBanner,
    AeButton,
    AeCard,
    AeCheckbox,
    AeCheckboxGroup,
    AeDisplayPreview,
    AeField,
    AeIconPicker,
    AeInlineQuestion,
    AeInput,
    AeSkeletonRows,
    PageLayout,
    RouterLink,
  ],
  templateUrl: './alert-settings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlertSettings {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  private readonly work = inject(UnsavedWork);
  protected readonly change = injectChange();

  /** Null until the first answer */
  protected readonly state = signal<State | null>(null);
  protected readonly problem = signal('');
  protected readonly draft = signal<Draft | null>(null);
  private readonly saved = signal('');
  protected readonly isRemoving = signal(false);

  protected readonly icons = ALERT_ICONS;
  protected readonly readable = ALERT_READABLE_LENGTH;
  protected readonly options = computed(() =>
    (this.state()?.displays ?? []).map(({ id, name, isOnline }) => ({
      value: id,
      label: name,
      hint: isOnline ? undefined : 'Hors ligne',
    })),
  );
  protected readonly isForAll = computed(
    () =>
      this.options().length > 0 &&
      this.draft()?.displayIds.length === this.options().length,
  );
  protected readonly isDrill = computed(() => this.draft()?.kind === 'drill');
  protected readonly isOver = computed(() => this.draft()?.kind === 'over');
  protected readonly isTooLong = computed(
    () => (this.draft()?.heading.trim().length ?? 0) > ALERT_READABLE_LENGTH,
  );

  /** Gadia does not know which display is in the staff room: the names let the person check */
  protected readonly chosenNames = computed(() => {
    const ids = this.draft()?.displayIds ?? [];
    return listed(
      this.options()
        .filter(({ value }) => ids.includes(value))
        .map(({ label }) => label),
    );
  });
  protected readonly missing = computed(() => {
    const draft = this.draft();
    if (!draft) return '';
    if (!draft.name.trim()) return 'Donnez un nom à l’alerte.';
    if (!draft.heading.trim()) return 'Écrivez une consigne.';
    if (this.isOver())
      return draft.minutes ? '' : 'Choisissez une durée de 1 à 60 minutes.';
    return draft.displayIds.length ? '' : 'Choisissez au moins un écran.';
  });
  protected readonly isChanged = computed(
    () =>
      this.draft() !== null && JSON.stringify(this.draft()) !== this.saved(),
  );

  private pending = Subscription.EMPTY;

  constructor() {
    this.load('evacuate');
    effect(() => this.work.exists.set(this.isChanged()));
    inject(DestroyRef).onDestroy(() => {
      this.pending.unsubscribe();
      this.work.exists.set(false);
    });
  }

  /** Reads everything again, then opens an alert by its kind or its identifier */
  protected load(asked: string) {
    this.pending.unsubscribe();
    this.problem.set('');
    this.pending = this.api.call('alerts.settings').subscribe({
      next: (state) => {
        this.state.set(state);
        const found = state.models.find(
          ({ id, kind }) => id === asked || kind === asked,
        );
        this.open(found ?? state.models[0]);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected open(model: AlertModel) {
    const { version: _version, ...draft } = model;
    this.show(draft);
    this.saved.set(JSON.stringify(draft));
  }

  protected add() {
    this.show({ ...NEW_ALERT });
    this.saved.set('');
  }

  private show(draft: Draft) {
    this.change.problem.set('');
    this.isRemoving.set(false);
    this.draft.set(draft);
  }

  protected set(values: Partial<Draft>) {
    this.draft.update((draft) => draft && { ...draft, ...values });
  }

  protected setIcon(icon: IconName | null) {
    if (icon) this.set({ icon: icon as Draft['icon'] });
  }

  protected chooseAll(isForAll: boolean) {
    this.set({
      displayIds: isForAll ? this.options().map(({ value }) => value) : [],
    });
  }

  protected save() {
    const draft = this.draft();
    if (!draft || this.missing()) return;
    const { id, kind: _kind, ...values } = draft;
    const texts = {
      ...values,
      name: values.name.trim(),
      heading: values.heading.trim(),
      text: values.text?.trim() || null,
    };
    const name = texts.name;
    if (!id)
      return this.change.send(
        this.api.call('alerts.create_model', { body: texts }),
        (created) => this.finish(`« ${name} » est ajoutée.`, created.id),
      );
    const { version } = this.state()!.models.find((one) => one.id === id)!;
    this.change.send(
      this.api.call('alerts.update_model', {
        params: { id },
        body: { ...texts, version },
      }),
      () =>
        this.finish(
          `« ${name} » est enregistrée. Le changement est noté dans le journal.`,
          id,
        ),
    );
  }

  protected remove() {
    const { id, name } = this.draft()!;
    if (!id) return this.load('evacuate');
    this.change.send(
      this.api.call('alerts.remove_model', { params: { id } }),
      () => this.finish(`« ${name} » est supprimée.`, 'evacuate'),
    );
  }

  private finish(text: string, next: string) {
    this.toaster.show(text, { tone: 'success' });
    this.load(next);
  }
}
