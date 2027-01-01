import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeCard,
  AeChoiceCard,
} from '@gadia/aether-ui';
import { of, Subscription, switchMap } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { injectChange } from '@shared/change';
import { listedName } from '@shared/person-name';
import { counted } from '@shared/texts';

import {
  compareChoices,
  describeFormFailure,
  isServed,
  PaperForm,
  ServedPupil,
} from './form-texts';

type Kept = 'known' | 'paper';

/**
 * Above the wishes of a level: asks them on paper, tells where the sheets are, then writes what they
 * say. A wish that was already there only changes when a person says so.
 */
@Component({
  selector: 'gadia-paper-wishes',
  imports: [AeActions, AeBanner, AeButton, AeCard, AeChoiceCard, RouterLink],
  templateUrl: './paper-wishes.html',
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaperWishes {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();
  protected readonly counted = counted;
  protected readonly listedName = listedName;

  readonly yearId = input.required<string>();
  readonly levelId = input.required<string>();
  readonly subjectName = input.required<(id: string) => string>();
  readonly saved = output<number>();

  protected readonly problem = signal('');

  /** Null for a level without any form, and missing until the answer comes */
  protected readonly form = signal<PaperForm | null | undefined>(undefined);
  private readonly sheets = computed(
    () =>
      this.form()
        ?.pupils.filter(isServed)
        .map(({ sheet }) => sheet) ?? [],
  );
  protected readonly waitingCount = computed(
    () => this.sheets().filter(({ state }) => state === 'review').length,
  );
  protected readonly returnedCount = computed(
    () => this.sheets().filter(({ state }) => state !== 'missing').length,
  );
  private readonly news = computed(() => {
    const form = this.form();
    return form ? compareChoices(form) : { fresh: [], different: [] };
  });
  protected readonly freshCount = computed(() => this.news().fresh.length);
  protected readonly different = computed(() => this.news().different);
  protected readonly total = computed(
    () => this.freshCount() + this.different().length,
  );

  private readonly decisions = signal<Record<string, Kept>>({});
  protected readonly leftCount = computed(
    () => this.different().filter(({ id }) => !this.decisions()[id]).length,
  );

  private reading = Subscription.EMPTY;

  constructor() {
    effect(() => {
      this.yearId();
      this.levelId();
      untracked(() => {
        this.form.set(undefined);
        this.load();
      });
    });
    inject(DestroyRef).onDestroy(() => this.reading.unsubscribe());
  }

  protected load() {
    this.reading.unsubscribe();
    this.problem.set('');
    this.decisions.set({});
    const levelId = this.levelId();
    this.reading = this.api
      .call('forms.index', { params: { id: this.yearId() } })
      .pipe(
        switchMap((forms) => {
          const last = forms.filter((form) => form.levelId === levelId).at(-1);
          if (!last) return of(null);
          return this.api.call('forms.show', { params: { id: last.id } });
        }),
      )
      .subscribe({
        next: (form) => this.form.set(form),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFormFailure(failure)),
      });
  }

  protected keptOf({ id }: ServedPupil) {
    return this.decisions()[id] ?? null;
  }

  protected decide({ id }: ServedPupil, kept: Kept | null) {
    if (kept)
      this.decisions.update((decisions) => ({ ...decisions, [id]: kept }));
  }

  protected name(ids: string[] | null | undefined) {
    return (ids ?? []).map(this.subjectName()).join(', ');
  }

  protected save() {
    const form = this.form();
    if (!form || this.leftCount()) return;
    const idsOf = (kept: Kept) =>
      this.different()
        .filter(({ id }) => this.decisions()[id] === kept)
        .map(({ id }) => id);
    const call = this.api.call('form_scans.save', {
      params: { id: form.id },
      body: { replacedIds: idsOf('paper'), keptIds: idsOf('known') },
    });
    this.change.send(
      call,
      ({ savedCount }) => {
        this.load();
        this.saved.emit(savedCount);
      },
      (failure) => {
        if (failure.code === 'E_CHOICES_DIFFER') this.load();
        return describeFormFailure(failure);
      },
    );
  }
}
