import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeSkeletonRows,
  AeTabPanel,
  AeTabs,
  AeToaster,
} from '@gadia/aether-ui';

import { describeFailure } from '@core/error-messages';
import { SchoolYears, yearName } from '@core/school-years';
import { UnsavedWork } from '@core/unsaved-work';
import { PageLayout } from '@shared/page-layout';
import { counted } from '@shared/texts';
import { YearSelect } from '@shared/year-select';
import { YearStrip } from '@shared/year-strip';

import { DraftList } from '../building/draft-list';
import { DraftStore } from '../building/draft-store';
import { HoursTab } from './hours-tab';
import { LimitsTab } from './limits-tab';
import { RulesStore } from './rules-store';
import { SubjectsTab } from './subjects-tab';

const TABS = [
  { value: 'indisponibilites', label: 'Indisponibilités' },
  { value: 'limites', label: 'Limites' },
  { value: 'matieres', label: 'Matières, repas et trajets' },
];

/**
 * What the timetables of a year have to respect. Nothing is calculated here: the API checks a
 * lesson against these rules when somebody places it.
 */
@Component({
  selector: 'gadia-constraints',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeEmptyState,
    AeSkeletonRows,
    AeTabPanel,
    AeTabs,
    HoursTab,
    LimitsTab,
    PageLayout,
    SubjectsTab,
    YearSelect,
    YearStrip,
  ],
  providers: [DraftList, DraftStore, RulesStore],
  templateUrl: './constraints.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Constraints {
  private readonly toaster = inject(AeToaster);
  protected readonly years = inject(SchoolYears);
  protected readonly store = inject(RulesStore);
  private readonly drafts = inject(DraftList);
  private readonly draft = inject(DraftStore);
  protected readonly describeFailure = describeFailure;
  protected readonly yearName = yearName;
  protected readonly tabs = TABS;

  readonly annee = input<string>();

  protected readonly tab = signal<string | undefined>(TABS[0].value);
  protected readonly isCopying = signal(false);
  protected readonly year = this.drafts.year;
  protected readonly canChange = computed(() => this.year()?.state !== 'over');
  private readonly limits = viewChild(LimitsTab);
  private readonly subjects = viewChild(SubjectsTab);

  /** The year whose constraints can be taken: the one just before */
  protected readonly former = computed(() => {
    const startsOn = this.year()?.startsOn ?? '';
    return (this.years.all() ?? [])
      .filter((one) => one.startsOn < startsOn)
      .sort((one, other) => other.startsOn.localeCompare(one.startsOn))
      .at(0);
  });

  constructor() {
    this.drafts.follow(this.annee, signal(undefined));
    const work = inject(UnsavedWork);
    effect(() => {
      const forms = [this.limits(), this.subjects()];
      work.exists.set(forms.some((form) => form?.isChanged()));
    });
    const yearId = computed(() => this.year()?.id);
    effect(() => {
      const id = yearId();
      if (id) untracked(() => this.store.open(id));
    });
    this.followDraft();
    inject(DestroyRef).onDestroy(() => {
      this.store.flush();
      this.years.view(null);
    });
  }

  protected show(tab: string | undefined) {
    this.store.flush();
    this.tab.set(tab);
  }

  protected copy(fromId: string) {
    this.isCopying.set(true);
    this.store.flush();
    this.store.copyFrom(fromId, {
      done: ({ copied, teachersLeft }) => {
        this.isCopying.set(false);
        const left = teachersLeft
          ? ` ${counted(teachersLeft, 'professeur n’a', 'professeurs n’ont')} pas encore de cours cette année : reprenez de nouveau après.`
          : '';
        const taken = copied
          ? `${counted(copied, 'contrainte reprise', 'contraintes reprises')}.`
          : 'Rien de nouveau à reprendre.';
        this.toaster.show(taken + left, {
          tone: copied ? 'success' : 'info',
        });
      },
      fail: (text) => {
        this.isCopying.set(false);
        this.store.problem.set(text);
      },
    });
  }

  /** The lessons already placed are checked again after each change of the constraints */
  private followDraft() {
    const version = computed(() => this.store.rules()?.version);
    let openId = '';
    effect(() => {
      const id = this.drafts.draftId();
      if (!id || version() === undefined) return;
      untracked(() => {
        if (id === openId) this.draft.load();
        else this.draft.open(id, this.year()!.id);
        openId = id;
      });
    });
  }
}
