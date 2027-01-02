import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeCell,
  AeDataTable,
  AeEmptyState,
  AeIcon,
  AeIconButton,
  AeInput,
  AeLine,
  AeLines,
  AeLineText,
  AeRadioGroup,
  AeSearchField,
  AeSegmentedControl,
  AeToaster,
  AeToggleTiles,
  AeWarning,
  ChoiceOption,
  isWideScreen,
  TableColumn,
} from '@gadia/aether-ui';

import { Abilities } from '@core/abilities';
import { ApiClient } from '@core/api-client';
import { Done } from '@features/class-forms/enrolment-texts';
import { LeaveSchool } from '@features/class-forms/leave-school';
import { PaperWishes } from '@features/paper-forms/paper-wishes';
import { SpecialityDrawer } from '@features/subjects/speciality-drawer';
import { injectChange } from '@shared/change';
import { listedName } from '@shared/person-name';
import { counted, plain } from '@shared/texts';

import {
  byText,
  canChoose,
  combine,
  countChosen,
  keyOf,
  PupilChoice,
} from './group-texts';
import { GroupsFrame } from './groups-frame';
import { GroupsStore } from './groups-store';

type Shown = 'all' | 'without';
type Part = 'training' | 'subjects' | 'options';

const FIRST_ROWS = 40;
const MOST_NAMED = 3;

/** How many pupils the API takes at once */
const MOST_AT_ONCE = 200;

/**
 * The specialities that each pupil chose for the year to come. On a phone, they are only read.
 */
@Component({
  selector: 'gadia-pupil-choices',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeCell,
    AeDataTable,
    AeEmptyState,
    AeIcon,
    AeIconButton,
    AeInput,
    AeLine,
    AeLines,
    AeLineText,
    AeRadioGroup,
    AeSearchField,
    AeSegmentedControl,
    AeToggleTiles,
    AeWarning,
    GroupsFrame,
    RouterLink,
    PaperWishes,
    SpecialityDrawer,
    LeaveSchool,
  ],
  providers: [GroupsStore],
  templateUrl: './pupil-choices.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PupilChoices {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  private readonly abilities = inject(Abilities);
  protected readonly store = inject(GroupsStore);
  protected readonly change = injectChange();
  private readonly paper = viewChild(PaperWishes);
  protected readonly canUsePaper = this.abilities.can('form.manage');
  protected readonly isWide = isWideScreen();
  protected readonly counted = counted;
  protected readonly listedName = listedName;

  /** A level with a single training leaves nothing to choose */
  protected readonly hasTrainings = computed(
    () => this.store.trainings().length > 1,
  );
  protected readonly partOptions = computed<{ value: Part; label: string }[]>(
    () => [
      ...(this.hasTrainings()
        ? [{ value: 'training' as const, label: 'Formation' }]
        : []),
      ...(this.store.hasSpecialities()
        ? [{ value: 'subjects' as const, label: 'Spécialités' }]
        : []),
      { value: 'options' as const, label: 'Options et langues' },
    ],
  );
  private readonly wantedPart = signal<Part | null>('subjects');
  protected readonly part = computed(() => {
    const parts = this.partOptions().map(({ value }) => value);
    return parts.find((one) => one === this.wantedPart()) ?? parts[0];
  });
  protected readonly showPart = (part: Part | null) =>
    this.wantedPart.set(part);
  protected readonly trainingOptions = computed<ChoiceOption[]>(() =>
    this.store.trainings().map(({ id, name, hasElectives }) => ({
      value: id,
      label: name,
      hint: hasElectives ? 'Avec des spécialités au choix' : undefined,
    })),
  );
  protected readonly trainingId = signal('');

  /** The training of the ticked pupils, when they all have the same */
  protected readonly sharedTraining = computed(() => {
    const ids = new Set(this.chosen().map(({ training }) => training?.id));
    return ids.size === 1 ? ([...ids][0] ?? null) : null;
  });
  protected readonly withoutElectives = computed(() =>
    this.chosen().filter((pupil) => !canChoose(pupil)),
  );
  protected readonly canChoose = canChoose;
  protected readonly former = this.store.former;
  protected readonly isLeaving = signal(false);
  protected readonly columns = computed<TableColumn[]>(() => [
    { key: 'name', label: 'Élève', width: '34%' },
    { key: 'class', label: 'Classe actuelle', width: '18%' },
    {
      key: 'choice',
      label: this.store.hasSpecialities()
        ? 'Spécialités et options'
        : 'Options et langues',
    },
    { key: 'edit', label: '', width: '52px' },
  ]);

  readonly annee = input<string>();
  readonly niveau = input<string>();

  protected readonly search = signal('');
  protected readonly classId = signal('');
  protected readonly shown = signal<Shown | null>('all');
  protected readonly combination = signal('');
  protected readonly isWhole = signal(false);

  protected readonly classes = computed(() => {
    const classes = new Map(
      this.store
        .pupils()
        .flatMap(({ formerClass }) =>
          formerClass ? [[formerClass.id, formerClass.name]] : [],
        ),
    );
    return [...classes]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => byText(a.name, b.name));
  });
  protected readonly without = computed(() =>
    this.store.pupils().filter((one) => !one.choice && canChoose(one)),
  );
  protected readonly views = computed(() => [
    {
      value: 'all' as const,
      label: `Tous, ${this.store.pupils().length}`,
    },
    {
      value: 'without' as const,
      label: `Sans vœu, ${this.without().length}`,
    },
  ]);
  protected readonly combinations = computed(() =>
    combine(this.store.pupils(), this.store.nameAll),
  );
  protected readonly parts = computed(() =>
    [
      {
        heading: 'Rares',
        hint: 'Peu d’élèves les ont choisies. Elles seront difficiles à placer.',
        list: this.combinations().filter(({ isRare }) => isRare),
      },
      {
        heading: 'Les autres',
        hint: '',
        list: this.combinations().filter(({ isRare }) => !isRare),
      },
    ].filter(({ list }) => list.length),
  );
  protected readonly combinationName = computed(
    () =>
      this.combinations().find(({ key }) => key === this.combination())?.name ??
      '',
  );

  protected readonly found = computed(() => {
    const [text, classId] = [plain(this.search().trim()), this.classId()];
    const [view, key] = [this.shown(), this.combination()];
    const trainingId = this.trainingId();
    return this.store
      .pupils()
      .filter(
        (pupil) =>
          (!text || plain(listedName(pupil)).includes(text)) &&
          (!classId || pupil.formerClass?.id === classId) &&
          (!trainingId || pupil.training?.id === trainingId) &&
          (view !== 'without' || (!pupil.choice && canChoose(pupil))) &&
          (!key || keyOf(pupil.choice?.subjectIds ?? []) === key),
      );
  });
  protected readonly rows = computed(() =>
    this.isWhole() ? this.found() : this.found().slice(0, FIRST_ROWS),
  );

  protected readonly chosenIds = signal<string[]>([]);
  protected readonly chosen = computed(() => {
    const ids = new Set(this.chosenIds());
    return this.store.pupils().filter(({ id }) => ids.has(id));
  });
  protected readonly chosenNames = computed(() => {
    const names = this.chosen().map(listedName);
    const others = names.length - MOST_NAMED;
    const named = names.slice(0, MOST_NAMED).join(', ');
    return others > 0 ? `${named} et ${counted(others, 'autre')}` : named;
  });
  protected readonly replaced = computed(() =>
    this.chosen().length > 1
      ? this.chosen().filter(({ choice }) => choice).length
      : 0,
  );

  protected readonly most = computed(() =>
    countChosen(this.store.electives()?.blocks ?? null),
  );
  /** Starts again when other pupils are ticked: one pupil shows their own choice */
  protected readonly subjectIds = linkedSignal<string[]>(() => {
    const [only, ...others] = this.chosen();
    return only && !others.length ? (only.choice?.subjectIds ?? []) : [];
  });

  /** What the school says that its pupils can choose */
  protected readonly offered = computed(() =>
    this.store.subjects().filter((one) => one.isElective && one.isActive),
  );
  protected readonly isChoosing = signal(false);
  protected readonly canImport = computed(() =>
    this.abilities.can('import.run'),
  );
  protected readonly canOffer = computed(() =>
    this.abilities.can('structure.manage'),
  );

  /** Those of the school and of this level come as tiles, the others from a list */
  private readonly added = signal<string[]>([]);
  private readonly usual = computed(
    () =>
      new Set([
        ...this.offered().map(({ id }) => id),
        ...(this.store.electives()?.offers.map(({ subjectId }) => subjectId) ??
          []),
        ...this.store
          .pupils()
          .flatMap(({ choice }) => choice?.subjectIds ?? []),
        ...this.added(),
      ]),
  );
  protected readonly tiles = computed(() =>
    this.store
      .subjects()
      .filter(({ id }) => this.usual().has(id))
      .map(({ id, shortName }) => ({ value: id, label: shortName }))
      .sort((a, b) => byText(a.label, b.label)),
  );
  protected readonly otherSubjects = computed(() =>
    this.store
      .subjects()
      .filter(
        ({ id, isActive, wholeId }) =>
          isActive && !this.usual().has(id) && (!wholeId || wholeId === id),
      )
      .sort((a, b) => byText(a.name, b.name)),
  );

  /** Options that every ticked pupil has, then those that only some have */
  protected readonly optionIds = computed(() => {
    const [first, ...others] = this.chosen();
    return (first?.optionIds ?? []).filter((id) =>
      others.every(({ optionIds }) => optionIds.includes(id)),
    );
  });
  protected readonly mixedIds = computed(() => {
    const shared = new Set(this.optionIds());
    const ids = this.chosen().flatMap(({ optionIds }) => optionIds);
    return [...new Set(ids)].filter((id) => !shared.has(id));
  });
  private readonly followed = computed(
    () => new Set(this.store.pupils().flatMap(({ optionIds }) => optionIds)),
  );
  protected readonly optionTiles = computed(() =>
    [...this.followed()]
      .map((id) => ({ value: id, label: this.store.subjectName(id) }))
      .sort((a, b) => byText(a.label, b.label)),
  );
  protected readonly newOptions = computed(() =>
    this.store
      .subjects()
      .filter(
        ({ id, isActive, isElective, wholeId }) =>
          isActive &&
          !isElective &&
          !this.followed().has(id) &&
          (!wholeId || wholeId === id),
      )
      .sort((a, b) => byText(a.name, b.name)),
  );

  constructor() {
    effect(() => {
      this.store.askedYear.set(this.annee());
      this.store.askedLevel.set(this.niveau());
      untracked(() => this.forget());
    });
  }

  protected showWithout() {
    this.trainingId.set('');
    this.shown.set('without');
    this.combination.set('');
    this.search.set('');
    this.classId.set('');
  }

  protected showCombination(key: string) {
    this.combination.update((known) => (known === key ? '' : key));
    this.shown.set('all');
  }

  protected addTile(select: HTMLSelectElement) {
    const id = select.value;
    if (!id) return;
    this.added.update((ids) => [...ids, id]);
    if (this.subjectIds().length < this.most())
      this.subjectIds.update((ids) => [...ids, id]);
    select.value = '';
  }

  protected finishPaper(count: number) {
    this.toaster.show(
      `${counted(count, 'vœu enregistré', 'vœux enregistrés')}.`,
      { tone: 'success' },
    );
    this.store.reload();
  }

  protected edit(pupil: PupilChoice) {
    this.change.problem.set('');
    this.chosenIds.set([pupil.id]);
  }

  protected save() {
    const [year, level] = [this.store.year(), this.store.level()];
    const pupilIds = this.chosenIds().slice(0, MOST_AT_ONCE);
    if (!year || !level || !pupilIds.length) return;
    const call = this.api.call('choices.update', {
      params: { id: year.id },
      body: { pupilIds, levelId: level.id, subjectIds: this.subjectIds() },
    });
    this.change.send(call, () => {
      const left = this.chosenIds().slice(MOST_AT_ONCE);
      this.toaster.show(
        `Vœux enregistrés pour ${counted(pupilIds.length, 'élève')}.`,
        { tone: 'success' },
      );
      this.chosenIds.set(left);
      this.store.reload();
      this.paper()?.load();
    });
  }

  /** They leave every level, group and class of the year to come */
  protected readonly finishDeparture = ({ text, undo }: Done) => {
    this.isLeaving.set(false);
    this.chosenIds.set([]);
    this.toaster.show(text, {
      tone: 'success',
      action: undo && { label: 'Annuler', run: undo },
    });
    this.store.reload();
  };

  /** Applies at once. What they had chosen goes away in a training without specialities */
  protected setTraining(trainingId: string | null) {
    const year = this.store.year();
    const pupilIds = this.chosenIds().slice(0, MOST_AT_ONCE);
    if (!year || !trainingId || !pupilIds.length) return;
    const call = this.api.call('choices.update_trainings', {
      params: { id: year.id },
      body: { pupilIds, trainingId },
    });
    this.change.send(call, () => {
      this.toaster.show(
        `${this.store.trainingName(trainingId)} pour ${counted(pupilIds.length, 'élève')}.`,
        { tone: 'success' },
      );
      this.store.reload();
    });
  }

  protected addOption(select: HTMLSelectElement) {
    const id = select.value;
    select.value = '';
    if (id) this.setOptions([...this.optionIds(), id]);
  }

  /** Applies at once: what the pupils do not share stays as it is */
  protected setOptions(ids: string[]) {
    const year = this.store.year();
    const pupilIds = this.chosenIds().slice(0, MOST_AT_ONCE);
    if (!year || !pupilIds.length) return;
    const known = this.optionIds();
    const added = ids.filter((id) => !known.includes(id));
    const removed = known.filter((id) => !ids.includes(id));
    const names = this.store.nameAll([...added, ...removed]);
    const call = this.api.call('choices.update_options', {
      params: { id: year.id },
      body: { pupilIds, added, removed },
    });
    this.change.send(call, () => {
      this.toaster.show(
        `${names} ${added.length ? 'ajouté à' : 'retiré à'} ${counted(pupilIds.length, 'élève')}.`,
        { tone: 'success' },
      );
      this.store.reload();
    });
  }

  private forget() {
    this.chosenIds.set([]);
    this.trainingId.set('');
    this.combination.set('');
    this.classId.set('');
  }
}
