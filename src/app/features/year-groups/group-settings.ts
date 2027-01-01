import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeCard,
  AeEmptyState,
  AeInput,
  AeProgress,
  AeSegmentedControl,
  AeSubjectMark,
  AeWarning,
} from '@gadia/aether-ui';
import { of, switchMap, tap } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { counted } from '@shared/texts';

import {
  byText,
  describeNeed,
  Electives,
  guessOffer,
  OfferDraft,
} from './group-texts';
import { GroupsFrame } from './groups-frame';
import { GroupsStore } from './groups-store';

const USUAL_BLOCKS = 3;
const BLOCKS = [2, 3, 4];
const BOXES = [
  { key: 'minSize', label: 'Minimum', name: 'Effectif minimum' },
  { key: 'maxSize', label: 'Maximum', name: 'Effectif maximum' },
  { key: 'maxTogether', label: 'En même temps', name: 'Groupes en même temps' },
] as const;
const MOST_DIGITS = 2;

type Drafts = Record<string, OfferDraft>;

const countBySubject = ({ choices }: Electives) => {
  const counts = new Map<string, number>();
  for (const id of choices.flatMap(({ subjectIds }) => subjectIds))
    counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
};

/**
 * How many blocks, and the size of the groups of each speciality. Nothing is made on this page.
 */
@Component({
  selector: 'gadia-group-settings',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeCard,
    AeEmptyState,
    AeInput,
    AeProgress,
    AeSegmentedControl,
    AeSubjectMark,
    AeWarning,
    GroupsFrame,
    RouterLink,
  ],
  providers: [GroupsStore],
  templateUrl: './group-settings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupSettings {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  protected readonly store = inject(GroupsStore);
  protected readonly change = injectChange();
  protected readonly boxes = BOXES;
  protected readonly blockOptions = BLOCKS.map((count) => ({
    value: String(count),
    label: String(count),
  }));

  readonly annee = input<string>();
  readonly niveau = input<string>();

  /** What is being done: the solver takes a few seconds */
  protected readonly doing = signal<'solver' | 'hand' | null>(null);
  protected readonly isSearching = computed(
    () => this.doing() === 'solver' && this.change.sending(),
  );

  /** Why the solver cannot make the groups, once it has been asked */
  protected readonly solverProblem = signal('');

  protected readonly blocks = linkedSignal(
    () => this.store.electives()?.blocks ?? USUAL_BLOCKS,
  );
  private readonly counts = computed(() => {
    const electives = this.store.electives();
    return electives ? countBySubject(electives) : new Map<string, number>();
  });
  protected readonly drafts = linkedSignal<Drafts>(() => {
    const electives = this.store.electives();
    if (!electives) return {};
    const { offers, version } = electives;
    const counts = countBySubject(electives);
    const known = new Map(offers.map((offer) => [offer.subjectId, offer]));
    const empty = { minSize: null, maxSize: null, maxTogether: null };
    return Object.fromEntries(
      [...new Set([...counts.keys(), ...known.keys()])].map((id) => {
        const { minSize, maxSize, maxTogether } =
          known.get(id) ??
          (version ? empty : guessOffer(counts.get(id) ?? 0, USUAL_BLOCKS));
        return [id, { minSize, maxSize, maxTogether }];
      }),
    );
  });
  protected readonly lines = computed(() =>
    Object.entries(this.drafts())
      .map(([id, draft]) => {
        const count = this.counts().get(id) ?? 0;
        return {
          id,
          draft,
          count,
          name: this.store.subjectName(id),
          need: describeNeed(count, draft, this.blocks()),
        };
      })
      .sort((a, b) => b.count - a.count || byText(a.name, b.name)),
  );
  protected readonly unset = computed(() =>
    this.lines().filter(
      ({ draft }) => !Object.values(draft).every((value) => value),
    ),
  );
  private readonly isWrong = computed(() =>
    this.lines().some(
      ({ draft }) => (draft.minSize ?? 0) > (draft.maxSize ?? Infinity),
    ),
  );
  protected readonly blocker = computed(() => {
    const unset = this.unset();
    if (unset.length)
      return {
        heading:
          unset.length > 1
            ? `${unset.length} matières n’ont pas encore de réglage.`
            : `${unset[0].name} n’a pas encore de réglage.`,
        detail: `${counted(unset[0].count, 'élève')} ${unset[0].count > 1 ? 'ont' : 'a'} choisi ${unset[0].name}. Remplissez la ligne pour continuer.`,
      };
    return this.isWrong()
      ? {
          heading: 'Un minimum dépasse son maximum.',
          detail: 'Corrigez la ligne signalée pour continuer.',
        }
      : null;
  });
  protected readonly blocksHint = computed(() => {
    if (this.blocks() === 3) return 'En Première : un par matière choisie.';
    return this.blocks() === 2
      ? 'C’est le nombre habituel en Terminale.'
      : 'Un bloc de plus que de matières : chaque élève a un bloc libre.';
  });

  constructor() {
    effect(() => {
      this.store.askedYear.set(this.annee());
      this.store.askedLevel.set(this.niveau());
    });
  }

  protected setBlocks(count: string | null) {
    if (count) this.blocks.set(Number(count));
  }

  protected write(id: string, key: keyof OfferDraft, box: HTMLInputElement) {
    const digits = box.value.replace(/\D/g, '').slice(0, MOST_DIGITS);
    box.value = digits;
    this.drafts.update((drafts) => ({
      ...drafts,
      [id]: { ...drafts[id], [key]: Number(digits) || null },
    }));
  }

  /** The settings are kept first, so that nothing is lost when the solver does not answer */
  protected make(how: 'solver' | 'hand') {
    const [year, level] = [this.store.year(), this.store.level()];
    const electives = this.store.electives();
    if (!year || !level || !electives || this.blocker()) return;
    const params = { id: year.id, levelId: level.id };
    this.doing.set(how);
    this.solverProblem.set('');
    let isKept = false;
    const call = this.keep(params, electives).pipe(
      tap(() => (isKept = true)),
      switchMap(() =>
        this.api.call('electives.propose', {
          params,
          body: { isByHand: how === 'hand' },
        }),
      ),
    );
    this.change.send(
      call,
      () =>
        this.router.navigate(['/annee/preparer/groupes/proposes'], {
          queryParams: { annee: year.id, niveau: level.id },
        }),
      (failure) => this.describe(failure, isKept),
    );
  }

  private keep(
    params: { id: string; levelId: string },
    { version, blocks, offers }: Electives,
  ) {
    const next = Object.entries(this.drafts()).map(([subjectId, draft]) => ({
      subjectId,
      minSize: draft.minSize!,
      maxSize: draft.maxSize!,
      maxTogether: draft.maxTogether!,
    }));
    const mark = (list: typeof next) =>
      list
        .map((one) =>
          [one.subjectId, one.minSize, one.maxSize, one.maxTogether].join(' '),
        )
        .sort()
        .join();
    const isSame = blocks === this.blocks() && mark(offers) === mark(next);
    return isSame
      ? of(null)
      : this.api.call('electives.update', {
          params,
          body: { version, blocks: this.blocks(), offers: next },
        });
  }

  /** Reading again forgets what was typed: only done once it is kept, or when somebody else changed it */
  private describe(failure: ApiFailure, isKept: boolean) {
    const text = describeFailure(failure);
    if (isKept || failure.code === 'E_CHANGED_MEANWHILE') this.store.reload();
    if (!failure.code?.startsWith('E_SOLVER')) return text;
    this.solverProblem.set(text);
    return '';
  }
}
