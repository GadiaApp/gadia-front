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
  AeField,
  AeInput,
  AeLine,
  AeLines,
  AeLineText,
  AeSortableList,
  AeToggleTiles,
  AeWarning,
} from '@gadia/aether-ui';

import { counted } from '@shared/texts';

import { ClassTrainings } from './class-trainings';
import { Classes, OptionRule, Priority, PRIORITY_TEXTS } from './class-texts';
import { byText } from './group-texts';
import { GroupsStore } from './groups-store';

export type ClassSettingDraft = Pick<
  Classes,
  'rules' | 'maxElectives' | 'priorities'
> & { classes: { classId: string; maxSize: number }[] };

const FIXED = 'fixed';
const FREE = 'free';
const WHERE = [
  { value: FREE, label: 'Peu importe' },
  { value: '1', label: 'Regrouper en 1 classe' },
  { value: '2', label: 'Regrouper en 2 classes au plus' },
  { value: '3', label: 'Regrouper en 3 classes au plus' },
  { value: FIXED, label: 'Je choisis les classes' },
];
const MOST_DIGITS = 2;

interface Draft {
  sizes: Record<string, number | null>;
  maxElectives: number | null;
  where: Record<string, { choice: string; classIds: string[] }>;
  priorities: Priority[];
}

const readDigits = (box: HTMLInputElement) => {
  const digits = box.value.replace(/\D/g, '').slice(0, MOST_DIGITS);
  box.value = digits;
  return Number(digits) || null;
};

const choiceOf = (rule?: OptionRule) => {
  if (!rule) return FREE;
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
    AeField,
    AeInput,
    AeLine,
    AeLines,
    AeLineText,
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
  protected readonly counted = counted;

  readonly classes = input.required<Classes>();
  readonly sending = input(false);

  /** "isByHand" when the person makes the classes alone */
  readonly asked = output<{ setting: ClassSettingDraft; isByHand: boolean }>();

  protected readonly draft = linkedSignal<Draft>(() => {
    const { classes, rules, maxElectives, priorities } = this.classes();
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
    };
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

  protected ask(isByHand: boolean) {
    if (this.lack()) return;
    const { sizes, maxElectives, where, priorities } = this.draft();
    const rules = Object.entries(where).flatMap(([subjectId, one]) => {
      if (one.choice === FREE) return [];
      const isFixed = one.choice === FIXED;
      return {
        subjectId,
        classIds: isFixed ? one.classIds : [],
        maxClasses: isFixed ? null : Number(one.choice),
      };
    });
    const classes = Object.entries(sizes).map(([classId, maxSize]) => ({
      classId,
      maxSize: maxSize!,
    }));
    this.asked.emit({
      setting: { classes, rules, maxElectives, priorities },
      isByHand,
    });
  }
}
