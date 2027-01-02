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
import { map, Observable, of, Subscription, switchMap } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { injectChange } from '@shared/change';
import { listedName } from '@shared/person-name';
import { counted } from '@shared/texts';

import {
  answerOfChoice,
  compareChoices,
  describeFormFailure,
  isServed,
  PaperForm,
  ServedPupil,
} from './form-texts';

type Kept = 'known' | 'paper';

/** Equal only when the same pupils have the same wishes to compare */
const describeNews = (form: PaperForm) => {
  const { fresh, different } = compareChoices(form);
  return JSON.stringify(
    [...fresh, ...different].map(({ id, choice, sheet }) => [
      id,
      choice?.levelId,
      choice && answerOfChoice(choice),
      sheet.answerIds,
    ]),
  );
};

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
    () =>
      this.sheets().filter(
        ({ state, isOwnFamily }) => state === 'review' && !isOwnFamily,
      ).length,
  );

  /** These wait for a colleague, and hold back nobody else */
  protected readonly familyCount = computed(
    () =>
      this.sheets().filter(
        ({ state, isOwnFamily }) => state !== 'missing' && isOwnFamily,
      ).length,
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

  protected readonly writtenCount = computed(
    () => this.freshCount() + this.idsOf('paper').length,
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

  load() {
    this.reading.unsubscribe();
    this.problem.set('');
    this.decisions.set({});
    const levelId = this.levelId();
    this.reading = this.api
      .call('forms.index', { params: { id: this.yearId() } })
      .pipe(
        switchMap((forms) => {
          const own = forms.filter((form) => form.levelId === levelId);
          const last =
            own.filter(({ printedAt }) => printedAt).at(-1) ?? own.at(-1);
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

  protected readonly answerOfChoice = answerOfChoice;

  protected name(ids: string[] | null | undefined) {
    const labels = new Map(
      this.form()?.options.map(({ id, label }) => [id, label]),
    );
    return (ids ?? [])
      .map((id) => labels.get(id) ?? this.subjectName()(id))
      .join(', ');
  }

  /**
   * The wishes are compared once more just before: a decision about a wish that changed since then
   * would erase another one.
   */
  protected save() {
    const form = this.form();
    if (!form || this.leftCount()) return;
    const params = { id: form.id };
    const body = {
      replacedIds: this.idsOf('paper'),
      keptIds: this.idsOf('known'),
    };
    const call = this.api
      .call('forms.show', { params })
      .pipe(
        switchMap((now): Observable<PaperForm | number> =>
          describeNews(now) === describeNews(form)
            ? this.api
                .call('form_scans.save', { params, body })
                .pipe(map(({ savedCount }) => savedCount))
            : of(now),
        ),
      );
    this.change.send(
      call,
      (result) => {
        if (typeof result === 'number') {
          this.load();
          this.saved.emit(result);
          return;
        }
        this.decisions.set({});
        this.form.set(result);
        this.change.problem.set(
          'Des vœux ont changé entre-temps. Rien n’est enregistré : vérifiez, puis recommencez.',
        );
      },
      (failure) => {
        if (failure.code === 'E_CHOICES_DIFFER') this.load();
        return describeFormFailure(failure);
      },
    );
  }

  private idsOf(kept: Kept) {
    return this.different()
      .filter(({ id }) => this.decisions()[id] === kept)
      .map(({ id }) => id);
  }
}
