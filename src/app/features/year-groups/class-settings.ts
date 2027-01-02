import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import {
  AeButton,
  AeCard,
  AeCheckbox,
  AeField,
  AeInput,
  AeLine,
  AeLines,
  AeLineText,
  AeSegmentedControl,
  AeSortableList,
  AeToggleTiles,
  AeWarning,
} from '@gadia/aether-ui';

import { counted } from '@shared/texts';

import { ClassTrainings } from './class-trainings';
import {
  Classes,
  isTrait,
  OPTIONAL_PRIORITIES,
  OptionRule,
  Priority,
  PRIORITY_TEXTS,
  Trait,
} from './class-texts';
import { byText } from './group-texts';
import { GroupsStore } from './groups-store';

export type ClassSettingDraft = Pick<
  Classes,
  'rules' | 'maxElectives' | 'priorities' | 'gathered' | 'planTypes'
> & { classes: { classId: string; maxSize: number }[] };

const FIXED = 'fixed';
const FREE = 'free';
const SPREAD = 'spread';
const WHERE = [
  { value: FREE, label: 'Peu importe' },
  { value: '1', label: 'Regrouper en 1 classe' },
  { value: '2', label: 'Regrouper en 2 classes au plus' },
  { value: '3', label: 'Regrouper en 3 classes au plus' },
  { value: SPREAD, label: 'Répartir dans toutes les classes' },
  { value: FIXED, label: 'Je choisis les classes' },
];
const WAYS = [
  { value: 'spread', label: 'Répartir' },
  { value: 'gather', label: 'Regrouper' },
];
const PLANS = (['ppre', 'pap', 'pps', 'pai'] as const).map((value) => ({
  value,
  label: value.toUpperCase(),
}));
const MOST_DIGITS = 2;

interface Draft {
  sizes: Record<string, number | null>;
  maxElectives: number | null;
  where: Record<string, { choice: string; classIds: string[] }>;
  priorities: Priority[];
  gathered: Trait[];
  planTypes: Classes['planTypes'];
}

const readDigits = (box: HTMLInputElement) => {
  const digits = box.value.replace(/\D/g, '').slice(0, MOST_DIGITS);
  box.value = digits;
  return Number(digits) || null;
};

const choiceOf = (rule?: OptionRule) => {
  if (!rule) return FREE;
  if (rule.isSpread) return SPREAD;
  return rule.maxClasses ? String(rule.maxClasses) : FIXED;
};

/**
 * What the school wants for its classes: their size, where each option goes, and what matters
 * first.
 */
@Component({
  selector: 'gadia-class-settings',
  imports: [
    AeButton,
    AeCard,
    AeCheckbox,
    AeField,
    AeInput,
    AeLine,
    AeLines,
    AeLineText,
    AeSegmentedControl,
    AeSortableList,
    AeToggleTiles,
    AeWarning,
    ClassTrainings,
  ],
  templateUrl: './class-settings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClassSettings {
  protected readonly store = inject(GroupsStore);
  protected readonly where = WHERE;
  protected readonly fixed = FIXED;
  protected readonly ways = WAYS;
  protected readonly plans = PLANS;
  protected readonly counted = counted;

  readonly classes = input.required<Classes>();
  readonly sending = input(false);

  /** "isByHand" when the person makes the classes alone */
  readonly asked = output<{ setting: ClassSettingDraft; isByHand: boolean }>();

  protected readonly draft = linkedSignal<Draft>(() => {
    const { classes, rules, maxElectives, priorities, gathered, planTypes } =
      this.classes();
    return {
      sizes: Object.fromEntries(
        classes.map(({ id, maxSize }) => [id, maxSize]),
      ),
      maxElectives,
      where: Object.fromEntries(
        rules.map((rule) => [
          rule.subjectId,
          { choice: choiceOf(rule), classIds: rule.classIds },
        ]),
      ),
      priorities,
      gathered,
      planTypes,
    };
  });
  protected readonly criteria = computed(() => {
    const { priorities, gathered } = this.draft();
    return OPTIONAL_PRIORITIES.map((id) => {
      const isActive = priorities.includes(id);
      const isGathered = isTrait(id) && gathered.includes(id);
      return {
        id,
        ...PRIORITY_TEXTS[id],
        isActive,
        way: isGathered ? 'gather' : 'spread',
        hasWays: isActive && isTrait(id),
        hasPlans: isActive && id === 'supportPlans',
      };
    });
  });
  protected readonly classTiles = computed(() =>
    this.classes().classes.map(({ id, name }) => ({ value: id, label: name })),
  );
  protected readonly options = computed(() => {
    const counts = new Map<string, number>();
    for (const id of this.classes().pupils.flatMap((one) => one.optionIds))
      counts.set(id, (counts.get(id) ?? 0) + 1);
    const { where, sizes } = this.draft();
    return [...counts]
      .map(([id, count]) => {
        const { choice, classIds } = where[id] ?? {
          choice: FREE,
          classIds: [],
        };
        const room = classIds.reduce((sum, one) => sum + (sizes[one] ?? 0), 0);
        const isFixed = choice === FIXED;
        return {
          id,
          count,
          choice,
          classIds,
          name: this.store.subjectName(id),
          isEmpty: isFixed && !classIds.length,
          isFull: isFixed && classIds.length > 0 && count > room,
        };
      })
      .sort((a, b) => byText(a.name, b.name));
  });
  protected readonly order = computed(() =>
    this.draft().priorities.map((id) => ({ id, ...PRIORITY_TEXTS[id] })),
  );
  protected readonly lack = computed(() => {
    if (Object.values(this.draft().sizes).some((size) => !size))
      return 'Donnez une taille à chaque classe.';
    const { priorities, planTypes } = this.draft();
    if (priorities.includes('supportPlans') && !planTypes.length)
      return 'Choisissez au moins un type de projet d’accompagnement.';
    const empty = this.options().find(({ isEmpty }) => isEmpty);
    return empty ? `Choisissez au moins une classe pour ${empty.name}.` : '';
  });

  protected resize(id: string, box: HTMLInputElement) {
    const size = readDigits(box);
    this.draft.update((draft) => ({
      ...draft,
      sizes: { ...draft.sizes, [id]: size },
    }));
  }

  protected limit(box: HTMLInputElement) {
    const maxElectives = readDigits(box);
    this.draft.update((draft) => ({ ...draft, maxElectives }));
  }

  protected place(
    id: string,
    change: { choice?: string; classIds?: string[] },
  ) {
    this.draft.update((draft) => {
      const known = draft.where[id] ?? { choice: FREE, classIds: [] };
      return {
        ...draft,
        where: { ...draft.where, [id]: { ...known, ...change } },
      };
    });
  }

  protected sort(order: { id: string }[]) {
    const priorities = order.map(({ id }) => id as Priority);
    this.draft.update((draft) => ({ ...draft, priorities }));
  }

  /** A new criterion comes before the last one, so that it changes little */
  protected toggle(id: Priority, isActive: boolean) {
    this.draft.update((draft) => {
      const others = draft.priorities.filter((one) => one !== id);
      const priorities = isActive
        ? [...others.slice(0, -1), id, ...others.slice(-1)]
        : others;
      return { ...draft, priorities };
    });
  }

  protected direct(id: Priority, way: string | null) {
    if (!isTrait(id)) return;
    this.draft.update((draft) => {
      const others = draft.gathered.filter((one) => one !== id);
      return {
        ...draft,
        gathered: way === 'gather' ? [...others, id] : others,
      };
    });
  }

  protected choosePlans(planTypes: Draft['planTypes']) {
    this.draft.update((draft) => ({ ...draft, planTypes }));
  }

  protected ask(isByHand: boolean) {
    if (this.lack()) return;
    const { sizes, where, ...draft } = this.draft();
    const rules = Object.entries(where).flatMap(([subjectId, one]) => {
      if (one.choice === FREE) return [];
      const isSpread = one.choice === SPREAD;
      return {
        subjectId,
        classIds: one.choice === FIXED ? one.classIds : [],
        maxClasses: Number(one.choice) || null,
        isSpread,
      };
    });
    const classes = Object.entries(sizes).map(([classId, maxSize]) => ({
      classId,
      maxSize: maxSize!,
    }));
    this.asked.emit({
      setting: { classes, rules, ...draft },
      isByHand,
    });
  }
}
