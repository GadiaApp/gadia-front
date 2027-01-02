import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeCheckbox,
  AeChoiceList,
  AeCounts,
  AeEffects,
  AeEmptyState,
  AeFooter,
  AeIcon,
  AeLine,
  AeLines,
  AeLineText,
  AeModal,
  AeNote,
  AeProgress,
  AeSegmentedControl,
  AeSidePanel,
  AeSkeletonRows,
  AeToaster,
  AeWarning,
  IconName,
  injectFocus,
} from '@gadia/aether-ui';
import { Observable, of, switchMap } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { yearName } from '@core/school-years';
import { injectChange } from '@shared/change';
import { formatDay } from '@shared/dates';
import { listedName } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import { ClassSettingDraft, ClassSettings } from './class-settings';
import {
  areBalanced,
  Classes,
  comparePlaces,
  countElectives,
  countOption,
  countPlaces,
  describeTraits,
  findProblems,
  isTrait,
  Places,
  placesOf,
  PRIORITY_TEXTS,
} from './class-texts';
import { byText } from './group-texts';
import { GroupsFrame } from './groups-frame';
import { GroupsStore } from './groups-store';

type View = 'plan' | 'settings';

const NO_LONGER = 'E_CHANGED_MEANWHILE';
const NOWHERE: Places = new Map();

const sortSetting = ({
  classes,
  rules,
  maxElectives,
  priorities,
  gathered,
  planTypes,
}: ClassSettingDraft) =>
  JSON.stringify([
    classes.map(({ classId, maxSize }) => `${classId} ${maxSize}`).sort(),
    rules
      .map((one) =>
        [
          one.subjectId,
          one.maxClasses,
          one.isSpread,
          ...[...one.classIds].sort(),
        ].join(' '),
      )
      .sort(),
    maxElectives,
    priorities,
    [...gathered].sort(),
    [...planTypes].sort(),
  ]);

/**
 * The classes of a level of the year to come: what the school wants, and what is proposed.
 * Nothing is real before somebody applies it.
 */
@Component({
  selector: 'gadia-year-classes',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeCheckbox,
    AeChoiceList,
    AeCounts,
    AeEffects,
    AeEmptyState,
    AeFooter,
    AeIcon,
    AeLine,
    AeLines,
    AeLineText,
    AeModal,
    AeNote,
    AeProgress,
    AeSegmentedControl,
    AeSidePanel,
    AeSkeletonRows,
    AeWarning,
    ClassSettings,
    GroupsFrame,
    RouterLink,
  ],
  providers: [GroupsStore],
  templateUrl: './year-classes.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class YearClasses {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  private readonly focus = injectFocus();
  protected readonly store = inject(GroupsStore);
  protected readonly change = injectChange();
  protected readonly application = injectChange();
  protected readonly counted = counted;
  protected readonly views = [
    { value: 'plan' as const, label: 'Proposition' },
    { value: 'settings' as const, label: 'Réglages' },
  ];

  readonly annee = input<string>();
  readonly niveau = input<string>();

  protected readonly data = signal<Classes | null>(null);
  protected readonly problem = signal('');
  protected readonly view = signal<View | null>('plan');
  protected readonly isSearching = signal(false);
  protected readonly solverProblem = signal('');
  protected readonly applied = signal('');

  protected readonly plan = computed(() => this.data()?.plan);
  private readonly places = computed(() => {
    const plan = this.plan();
    return plan ? placesOf(plan) : NOWHERE;
  });
  private readonly kept = computed(
    () =>
      new Set(
        this.plan()
          ?.pupils.filter(({ isKept }) => isKept)
          .map(({ id }) => id),
      ),
  );
  private readonly pupils = computed(
    () => new Map(this.data()?.pupils.map((one) => [one.id, one])),
  );
  private readonly names = {
    pupil: (id: string) => {
      const pupil = this.pupils().get(id);
      return pupil ? listedName(pupil) : 'Un élève parti';
    },
    subject: this.store.subjectName,
  };
  protected readonly problems = computed(() => {
    const data = this.data();
    return data?.plan ? findProblems(data, this.places(), this.names) : [];
  });
  protected readonly placedCount = computed(
    () => [...this.places().values()].filter((id) => id !== null).length,
  );
  protected readonly counts = computed(() => [
    { label: 'élèves avec une classe', count: this.placedCount() },
    {
      label: 'élèves sans classe',
      count: this.places().size - this.placedCount(),
    },
    { label: 'souhaits non respectés', count: this.problems().length },
  ]);
  protected readonly unplaced = computed(() =>
    [...this.places()]
      .filter(([, classId]) => !classId)
      .map(([id]) => ({ id, ...this.describe(id) }))
      .sort((a, b) => byText(a.name, b.name)),
  );
  protected readonly cards = computed(() => {
    const data = this.data();
    if (!data?.plan) return [];
    const places = this.places();
    const [sizes, electives] = [
      countPlaces(places),
      countElectives(data, places),
    ];
    const optionIds = [...new Set(data.pupils.flatMap((one) => one.optionIds))];
    const options = optionIds
      .map((id) => ({
        name: this.store.subjectName(id),
        counts: countOption(data, places, id),
      }))
      .sort((a, b) => byText(a.name, b.name));
    const { marked, isMoved } = data.plan;
    return data.classes.map(({ id, name, maxSize }) => {
      const count = marked?.find(({ classId }) => classId === id)?.count;
      const kept = [...places].filter(
        ([pupilId, classId]) => classId === id && this.kept().has(pupilId),
      ).length;
      return {
        id,
        name,
        maxSize,
        size: sizes.get(id) ?? 0,
        options:
          options
            .filter(({ counts }) => counts.get(id))
            .map((one) => `${one.name} ${one.counts.get(id)}`)
            .join(', ') || 'Aucune option',
        electives: counted(
          electives.get(id) ?? 0,
          'spécialité différente',
          'spécialités différentes',
        ),
        marked:
          count === undefined
            ? ''
            : `${counted(count, 'élève')} avec des punitions ou sanctions${isMoved ? ', au dernier calcul' : ''}`,
        traits: describeTraits(data.plan!, id),
        kept: kept
          ? `${counted(kept, 'élève gardé', 'élèves gardés')} ici`
          : '',
        problems: this.problems().filter(({ classId }) => classId === id),
      };
    });
  });
  protected readonly criteria = computed(() => {
    const data = this.data();
    if (!data?.plan) return [];
    const { marked, isMoved } = data.plan;
    return data.priorities.map((id) => {
      const missed = this.problems().filter((one) => one.priority === id);
      const isEven = id !== 'sizes' || areBalanced(data, this.places());
      const isRespected = !missed.length && isEven;
      const count = counted(missed.length, 'non respecté', 'non respectés');
      const broken = missed.length ? count : 'Pas tout à fait';
      const isCounted = id === 'behaviour' || isTrait(id);
      const isGathered = isTrait(id) && data.gathered.includes(id);
      const way = isGathered ? 'Regroupé' : 'Réparti';
      const calculated = marked ? `${way} au dernier calcul` : 'Pas calculé';
      const result = isRespected ? 'Respecté' : broken;
      return {
        id,
        ...PRIORITY_TEXTS[id],
        isCounted,
        isRespected: isCounted ? !!marked && !isMoved : isRespected,
        isBroken: !isCounted && !isRespected,
        result: isCounted ? calculated : result,
      };
    });
  });
  protected readonly optionGroups = computed(() => {
    const data = this.data();
    const names = new Map(data?.classes.map(({ id, name }) => [id, name]));
    return (data?.plan?.optionGroups ?? []).map(
      ({ subjectId, classIds, count, isWholeClass }, rank) => ({
        rank,
        count,
        isWholeClass,
        name: this.store.subjectName(subjectId),
        classes: listed(classIds.map((id) => names.get(id) ?? '').sort(byText)),
      }),
    );
  });
  protected readonly sharedGroups = computed(() =>
    this.optionGroups().filter(({ isWholeClass }) => !isWholeClass),
  );

  /** The class or the pupil in the panel */
  protected readonly openClassId = signal<string | null>(null);
  protected readonly openPupilId = signal<string | null>(null);
  protected readonly openCard = computed(() =>
    this.cards().find(({ id }) => id === this.openClassId()),
  );
  protected readonly members = computed(() => {
    const id = this.openClassId();
    return [...this.places()]
      .filter(([, classId]) => id !== null && classId === id)
      .map(([pupilId]) => ({
        id: pupilId,
        ...this.describe(pupilId),
        isKept: this.kept().has(pupilId),
      }))
      .sort((a, b) => byText(a.name, b.name));
  });
  protected readonly panel = computed(() => {
    const id = this.openPupilId();
    if (id) {
      const { name, detail } = this.describe(id);
      return { heading: name, subtitle: detail };
    }
    const card = this.openCard();
    return {
      heading: card?.name ?? '',
      subtitle: card
        ? `${counted(card.size, 'élève')}, ${card.maxSize} au plus`
        : '',
    };
  });
  protected readonly targetId = signal<string | null>(null);
  protected readonly isKeptThere = signal(true);
  protected readonly targets = computed(() => {
    const [data, id] = [this.data(), this.openPupilId()];
    if (!data || !id) return [];
    return comparePlaces(data, this.places(), id, this.names).map((one) => ({
      value: one.classId,
      label: `${one.name}, ${counted(one.size, 'élève')}`,
      hint: this.describeMove(one.broken.length, one.repaired),
      warnings: one.broken.length
        ? one.broken.map(({ text }) => text)
        : undefined,
    }));
  });

  protected readonly isApplying = signal(false);
  protected readonly effects = computed(() => {
    const year = this.store.year();
    const waiting = this.unplaced().length;
    const broken = this.problems().length;
    const groups = this.sharedGroups().length;
    const effects: { icon: IconName; text: string }[] = [
      {
        icon: 'users-three',
        text: `${counted(this.cards().length, 'classe reçoit ses élèves', 'classes reçoivent leurs élèves')} pour ${year ? yearName(year) : 'la rentrée'}.`,
      },
      {
        icon: 'student',
        text: `${counted(this.placedCount(), 'élève a', 'élèves ont')} une classe.`,
      },
    ];
    if (waiting)
      effects.push({
        icon: 'warning',
        text: `${counted(waiting, 'élève reste', 'élèves restent')} sans classe. Vous pourrez les placer à la main.`,
      });
    if (broken)
      effects.push({
        icon: 'warning',
        text: `${counted(broken, 'souhait n’est pas respecté', 'souhaits ne sont pas respectés')}.`,
      });
    if (groups)
      effects.push({
        icon: 'books',
        text: `${counted(groups, 'groupe')} d’options et de langues, sans professeur.`,
      });
    return effects;
  });
  protected readonly start = computed(() => {
    const year = this.store.year();
    return year ? formatDay(year.startsOn) : '';
  });

  constructor() {
    effect(() => {
      this.store.askedYear.set(this.annee());
      this.store.askedLevel.set(this.niveau());
    });
    effect(() => {
      const [yearId, levelId] = [this.store.year()?.id, this.store.level()?.id];
      untracked(() => {
        this.data.set(null);
        this.applied.set('');
        this.solverProblem.set('');
        this.closePanel();
        if (yearId && levelId) this.read(true);
      });
    });
  }

  protected showClass(id: string) {
    this.openPupilId.set(null);
    this.openClassId.update((known) => (known === id ? null : id));
  }

  protected showPupil(id: string) {
    this.change.problem.set('');
    this.targetId.set(null);
    this.isKeptThere.set(true);
    this.openStep(id);
  }

  protected backToClass() {
    this.openStep(null);
  }

  protected closePanel() {
    this.openClassId.set(null);
    this.openPupilId.set(null);
  }

  /** The setting is kept first, so that nothing is lost when the solver does not answer */
  protected propose({
    setting,
    isByHand,
  }: {
    setting: ClassSettingDraft;
    isByHand: boolean;
  }) {
    const params = this.params();
    const data = this.data();
    if (!params || !data) return;
    const known = {
      ...data,
      classes: data.classes.map(({ id, maxSize }) => ({
        classId: id,
        maxSize,
      })),
    };
    const isSame = sortSetting(known) === sortSetting(setting);
    const keep = isSame
      ? of(null)
      : this.api.call('classes.update', {
          params,
          body: { version: data.version, ...setting },
        });
    this.ask(
      keep.pipe(
        switchMap(() =>
          this.api.call('classes.propose', { params, body: { isByHand } }),
        ),
      ),
      isByHand,
    );
  }

  protected proposeAgain() {
    const params = this.params();
    if (params)
      this.ask(this.api.call('classes.propose', { params, body: {} }), false);
  }

  protected keep(id: string, isKept: boolean) {
    const { name } = this.describe(id);
    this.write(
      { pupilId: id, classId: this.places().get(id) ?? null, isKept },
      isKept
        ? `${name} ne bougera pas au prochain calcul.`
        : `${name} pourra changer de classe au prochain calcul.`,
    );
  }

  protected move() {
    const [id, classId] = [this.openPupilId(), this.targetId()];
    if (!id || !classId) return;
    const name = this.data()?.classes.find((one) => one.id === classId)?.name;
    this.write(
      { pupilId: id, classId, isKept: this.isKeptThere() },
      `${this.describe(id).name} passe en ${name}.`,
      () => this.openStep(null),
    );
  }

  protected openApplication() {
    this.application.problem.set('');
    this.isApplying.set(true);
  }

  protected apply() {
    const plan = this.plan();
    if (!plan) return;
    const placed = counted(this.placedCount(), 'élève a', 'élèves ont');
    const call = this.api.call('classes.apply', {
      params: { id: plan.id },
      body: { version: plan.version },
    });
    this.application.send(
      call,
      () => {
        this.isApplying.set(false);
        this.closePanel();
        this.applied.set(`${placed} une classe pour la rentrée.`);
        this.read();
      },
      (failure) => this.describeRefusal(failure),
    );
  }

  /**
   * The button that changes the content of the panel goes away with it. The title stays until the
   * panel closes: the browser can then give the focus back.
   */
  private openStep(pupilId: string | null) {
    this.openPupilId.set(pupilId);
    if (this.openClassId() !== null) this.focus('ae-side-panel h2');
  }

  private ask(call: Observable<unknown>, isByHand: boolean) {
    this.closePanel();
    this.solverProblem.set('');
    this.applied.set('');
    this.isSearching.set(!isByHand);
    this.change.send(
      call,
      () => {
        this.isSearching.set(false);
        this.view.set('plan');
        this.read();
      },
      (failure) => {
        this.isSearching.set(false);
        const text = this.describeRefusal(failure);
        if (!failure.code?.startsWith('E_SOLVER')) return text;
        this.read();
        this.solverProblem.set(text);
        return '';
      },
    );
  }

  private write(
    pupil: { pupilId: string; classId: string | null; isKept: boolean },
    text: string,
    done: () => void = () => undefined,
  ) {
    const plan = this.plan();
    if (!plan) return;
    const call = this.api.call('classes.move', {
      params: { id: plan.id },
      body: { version: plan.version, ...pupil },
    });
    this.change.send(
      call,
      () => {
        this.toaster.show(text, { tone: 'success' });
        done();
        this.read();
      },
      (failure) => this.describeRefusal(failure),
    );
  }

  private describeRefusal(failure: ApiFailure) {
    if (failure.code === NO_LONGER) this.read();
    return describeFailure(failure);
  }

  private params() {
    const [year, level] = [this.store.year(), this.store.level()];
    return year && level ? { id: year.id, levelId: level.id } : null;
  }

  private read(isFirst = false) {
    const params = this.params();
    if (!params) return;
    this.api.call('classes.show', { params }).subscribe({
      next: (data) => {
        if (params.levelId !== this.store.level()?.id) return;
        this.problem.set('');
        this.data.set(data);
        if (isFirst) this.view.set(data.plan ? 'plan' : 'settings');
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  private describe(id: string) {
    const pupil = this.pupils().get(id);
    const subjects = this.store.nameAll(pupil?.subjectIds ?? []);
    const options = this.store.nameAll(pupil?.optionIds ?? []);
    const parts = [pupil?.className, subjects, options].filter(Boolean);
    return { name: this.names.pupil(id), detail: parts.join('. ') };
  }

  private describeMove(broken: number, repaired: number) {
    if (repaired)
      return repaired > 1
        ? `${repaired} souhaits de plus seront respectés.`
        : 'Un souhait de plus sera respecté.';
    return broken ? 'Ce que cela casse :' : 'Cela ne casse rien.';
  }
}
