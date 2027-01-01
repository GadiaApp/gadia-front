import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeButton,
  AeCheckbox,
  AeField,
  AeIcon,
  AeInput,
  AeRadioGroup,
} from '@gadia/aether-ui';
import {
  AeCheckStep,
  AeImportanceScale,
  Importance,
} from '@gadia/aether-ui/timetable';

import { formatClock } from '@shared/dates';
import { nameOf } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import { CalculationStore, Keeps } from './calculation-store';
import {
  describeCause,
  describeLeftOut,
  describeMissing,
  describeProblem,
  describeTooMany,
  findPreset,
  FIX_LINKS,
  Levels,
  levelsOf,
  Preference,
  PREFERENCES,
  PresetId,
  PRESETS,
  Protected,
  PROTECTED,
  RuleFamily,
  sortFamilies,
} from './calculation-texts';
import {
  durationsUpTo,
  USUAL_SECONDS,
  writeDuration,
} from './calculation-view';

/** What a calculation does with the lessons that have a place */
type Plan = 'locked' | 'placed' | 'improved';

const IMPORTANCES: Importance[] = [
  'none',
  'little',
  'medium',
  'high',
  'highest',
];

/**
 * What a person reads and chooses before a calculation. Nothing leaves for the solver while the
 * check says that no timetable can exist.
 */
@Component({
  selector: 'gadia-calculation-setup',
  imports: [
    AeButton,
    AeCheckbox,
    AeCheckStep,
    AeField,
    AeIcon,
    AeImportanceScale,
    AeInput,
    AeRadioGroup,
    RouterLink,
  ],
  templateUrl: './calculation-setup.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalculationSetup {
  protected readonly store = inject(CalculationStore);
  protected readonly preferences = PREFERENCES;
  protected readonly fixLinks = FIX_LINKS;
  protected readonly describeLeftOut = describeLeftOut;
  protected readonly writeDuration = writeDuration;

  protected readonly presets = PRESETS.map(({ id, name, detail }) => ({
    value: id,
    label: name,
    hint: detail,
  }));

  private readonly lessons = computed(() => [
    ...(this.store.book()?.lessons.values() ?? []),
  ]);
  private readonly placed = computed(() =>
    this.lessons().filter(({ weekday }) => weekday !== null),
  );
  protected readonly waitingCount = computed(
    () => this.lessons().length - this.placed().length,
  );
  private readonly lockedCount = computed(
    () => this.placed().filter(({ isLocked }) => isLocked).length,
  );

  protected readonly plan = signal<Plan>('locked');
  private readonly keeps = computed<Keeps>(() =>
    this.plan() === 'placed' ? 'placed' : 'locked',
  );
  protected readonly sides = PROTECTED;
  protected readonly chosenSides = signal(PROTECTED.map(({ id }) => id));
  protected readonly protects = computed(() =>
    this.plan() === 'improved' ? this.chosenSides() : [],
  );
  protected readonly keepsOptions = computed(() => [
    {
      value: 'locked' as const,
      label: 'Garder les séances verrouillées',
      hint: `${this.staying(this.lockedCount())} Les autres peuvent changer de place.`,
    },
    {
      value: 'placed' as const,
      label: 'Garder toutes les séances déjà placées',
      hint: `${this.staying(this.placed().length)} Le calcul place seulement celles qui restent.`,
    },
    ...(this.store.solver()?.canProtect
      ? [
          {
            value: 'improved' as const,
            label: 'Améliorer cette grille, sans perdant',
            hint: `Le calcul part de la grille actuelle. ${this.waitingCount() ? 'Il faut d’abord donner une place à toutes les séances.' : 'Les séances verrouillées ne bougent pas.'}`,
          },
        ]
      : []),
  ]);

  /** Nothing is set aside before the person says so */
  protected readonly relaxed = signal<RuleFamily[]>([]);
  protected readonly families = computed(() =>
    sortFamilies(this.store.last()?.findings ?? []),
  );
  protected readonly isRelaxing = linkedSignal(() =>
    this.families().some(({ isNamed }) => isNamed),
  );
  protected readonly emptyGroups = computed(() => {
    const [check, names] = [this.store.check(), this.store.names()];
    return check && names ? listed(check.emptyGroupIds.map(names.group)) : '';
  });
  protected readonly ignored = computed(() => {
    const ignored: string[] = this.store.solver()?.ignored ?? [];
    return PREFERENCES.filter(({ id }) => ignored.includes(id)).map(
      ({ name }) => name,
    );
  });
  protected readonly keptText = computed(() => {
    const count =
      this.plan() !== 'placed' ? this.lockedCount() : this.placed().length;
    return `${counted(count, 'séance gardée', 'séances gardées')} à ${count > 1 ? 'leur' : 'sa'} place`;
  });
  protected readonly waitingText = computed(() =>
    this.plan() === 'improved'
      ? 'Grille actuelle à améliorer'
      : `${counted(this.waitingCount(), 'séance')} à placer`,
  );

  protected readonly durations = computed(() =>
    durationsUpTo(this.store.solver()?.mostSeconds ?? USUAL_SECONDS),
  );
  protected readonly maxSeconds = linkedSignal(() => {
    const offered = this.durations().map(({ seconds }) => seconds);
    return offered.includes(USUAL_SECONDS) ? USUAL_SECONDS : offered.at(-1)!;
  });

  private readonly keptLevels = computed(() => this.store.solver()?.levels, {
    equal: (one, other) => JSON.stringify(one) === JSON.stringify(other),
  });
  protected readonly levels = linkedSignal<Levels>(
    () => this.keptLevels() ?? levelsOf('balanced'),
  );
  protected readonly preset = computed(() => findPreset(this.levels()));
  protected readonly presetText = computed(
    () =>
      PRESETS.find(({ id }) => id === this.preset())?.name.toLowerCase() ??
      'vos réglages',
  );
  protected readonly isDetailed = signal(false);

  /** Everything that must be corrected first, whoever found it */
  protected readonly obstacles = computed(() => {
    const [check, names] = [this.store.check(), this.store.names()];
    if (!check || !names) return [];
    return [
      ...check.missing.map((one) => describeMissing(one, names)),
      ...check.findings.map((one) => describeCause(one, names)),
    ];
  });
  protected readonly tooMany = computed(() =>
    (this.store.check()?.tooMany ?? []).map(describeTooMany),
  );
  protected readonly isBlocked = computed(
    () => this.obstacles().length + this.tooMany().length > 0,
  );
  protected readonly lacksSide = computed(
    () => this.plan() === 'improved' && !this.chosenSides().length,
  );
  protected readonly leftOut = computed(
    () => this.store.check()?.leftOut ?? [],
  );

  protected readonly startHelp = computed(() => {
    if (this.isBlocked()) return 'Corrigez d’abord les points du contrôle.';
    if (this.lacksSide())
      return 'Dites qui ne doit pas y perdre : les élèves, les professeurs ou les deux.';
    return 'Vous pourrez fermer la page et revenir.';
  });

  /** Why the solver cannot be used now, or nothing */
  protected readonly breakdown = computed(() => {
    const code =
      this.store.solver()?.problem ?? this.store.checkFailure()?.code ?? null;
    return code === null ? '' : describeProblem(code);
  });
  protected readonly busy = computed(() => {
    const busy = this.store.solver()?.busy;
    if (!busy) return null;
    const end = new Date(busy.startedAt).getTime() + busy.maxSeconds * 1000;
    return {
      timetableId: busy.timetableId,
      text: `${nameOf(busy.author)} l’a lancé à ${formatClock(busy.startedAt)}. Il s’arrêtera vers ${formatClock(end)} au plus tard.`,
    };
  });

  constructor() {
    const canAsk = computed(() => this.store.solver()?.problem === null);
    effect(() => {
      const [keeps, relaxed] = [this.keeps(), this.relaxed()];
      const protects = this.protects();
      if (canAsk())
        untracked(() => this.store.verify(keeps, relaxed, protects));
    });
  }

  protected choosePreset(id: PresetId | null) {
    if (id) this.levels.set(levelsOf(id));
  }

  protected importanceOf = (id: Preference) => IMPORTANCES[this.levels()[id]];

  protected setImportance(id: Preference, importance: Importance) {
    this.levels.update((levels) => ({
      ...levels,
      [id]: IMPORTANCES.indexOf(importance),
    }));
  }

  protected relax(id: RuleFamily, isOn: boolean) {
    this.relaxed.update((known) => [
      ...known.filter((one) => one !== id),
      ...(isOn ? [id] : []),
    ]);
  }

  protected protect(id: Protected, isOn: boolean) {
    this.chosenSides.update((known) => [
      ...known.filter((one) => one !== id),
      ...(isOn ? [id] : []),
    ]);
  }

  protected retry() {
    this.store.load();
    this.store.verify(this.keeps(), this.relaxed(), this.protects());
  }

  protected start() {
    this.store.start({
      keeps: this.keeps(),
      maxSeconds: this.maxSeconds(),
      levels: this.levels(),
      relaxed: this.relaxed(),
      protects: this.protects(),
    });
  }

  private staying(count: number) {
    if (!count) return 'Aucune séance n’est fixée.';
    return count > 1
      ? `${count} séances ne bougent pas.`
      : 'Une séance ne bouge pas.';
  }
}
