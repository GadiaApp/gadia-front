import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeInlineQuestion,
  AeInput,
  AeSegmentedControl,
  AeSwitch,
  AeToaster,
} from '@gadia/aether-ui';

import { listed } from '@shared/texts';

import { Issue } from '../building/draft-texts';
import { BrokenLessons } from './broken-lessons';
import { LimitsDrawer } from './limits-drawer';
import {
  Audience,
  DEGREES,
  LimitKind,
  LimitRow,
  LIMITS,
  readValue,
  sayLimit,
  writeValue,
} from './rule-texts';
import { Named, RulesStore } from './rules-store';

const AUDIENCES: { value: Audience; label: string }[] = [
  { value: 'teacher', label: 'Professeurs' },
  { value: 'class', label: 'Classes' },
];

interface Field {
  text: string;
  degree: string;
}

type Fields = Record<string, Field>;

const keyOf = (audience: Audience, kind: LimitKind) => `${audience} ${kind}`;
const isSame = (one: unknown, other: unknown) =>
  JSON.stringify(one) === JSON.stringify(other);

const fieldsOf = (limits: LimitRow[]): Fields =>
  Object.fromEntries(
    AUDIENCES.flatMap(({ value: audience }) =>
      LIMITS.map(({ kind, unit }) => {
        const own = limits.find(
          (one) => one.audience === audience && one.kind === kind,
        );
        const degree = own?.isRequired === false ? 'wished' : 'required';
        const text = writeValue(unit, own?.value ?? null);
        return [keyOf(audience, kind), { text, degree }];
      }),
    ),
  );

/**
 * What the school asks for all its teachers or all its classes, and who does not follow it.
 */
@Component({
  selector: 'gadia-limits-tab',
  imports: [
    AeBanner,
    AeButton,
    AeInlineQuestion,
    AeInput,
    AeSegmentedControl,
    AeSwitch,
    BrokenLessons,
    LimitsDrawer,
  ],
  templateUrl: './limits-tab.html',
  host: { class: 'flex flex-col gap-5' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LimitsTab {
  private readonly store = inject(RulesStore);
  private readonly toaster = inject(AeToaster);
  protected readonly audiences = AUDIENCES;
  protected readonly degrees = DEGREES;
  protected readonly codes: Issue['code'][] = [
    ...LIMITS.map(({ kind }) => kind),
    'recess',
  ];

  readonly canChange = input(true);

  protected readonly audience = signal<Audience>('teacher');
  protected readonly problem = signal('');
  protected readonly sending = signal(false);

  /** Whose exceptions are open: null for new ones */
  protected readonly editing = signal<{ target: Named | null } | null>(null);

  private readonly limits = computed(() => this.store.rules()?.limits ?? []);
  private readonly origin = computed(
    () =>
      fieldsOf(
        this.limits().filter(
          ({ teacherId, groupId }) => !teacherId && !groupId,
        ),
      ),
    { equal: isSame },
  );
  private readonly fields = linkedSignal(() => this.origin());
  readonly isChanged = computed(() => !isSame(this.fields(), this.origin()));

  protected readonly protectsRecess = computed(
    () => this.store.rules()?.protectsRecess ?? false,
  );
  protected readonly longLessonCount = computed(
    () => this.store.rules()?.longLessonCount ?? 0,
  );
  protected readonly isAskingRecess = signal(false);

  protected readonly rows = computed(() =>
    LIMITS.map(({ kind, label, unit }) => {
      const field = this.fields()[keyOf(this.audience(), kind)];
      return {
        kind,
        label,
        unit,
        ...field,
        isWrong: readValue(unit, field.text) === undefined,
        exceptions: this.exceptionsTo(kind),
      };
    }),
  );
  protected readonly missing = computed(() => {
    const wrong = AUDIENCES.flatMap(({ value: audience }) =>
      LIMITS.filter(
        ({ kind, unit }) =>
          readValue(unit, this.fields()[keyOf(audience, kind)].text) ===
          undefined,
      ).map(({ label }) => label.split(',')[0].toLowerCase()),
    );
    return wrong.length ? `À corriger : ${listed([...new Set(wrong)])}.` : '';
  });

  /** The lessons that fit nowhere else are told before the rule makes the grid impossible */
  protected askRecess(isOn: boolean) {
    if (isOn && this.longLessonCount() > 0) this.isAskingRecess.set(true);
    else this.saveRecess(isOn, false);
  }

  protected saveRecess(protectsRecess: boolean, exemptsLongLessons: boolean) {
    this.problem.set('');
    this.sending.set(true);
    this.store.sendRecess(
      { protectsRecess, exemptsLongLessons },
      {
        done: () => {
          this.sending.set(false);
          this.isAskingRecess.set(false);
          this.toaster.show(
            protectsRecess
              ? 'Les récréations sont protégées.'
              : 'Les cours peuvent traverser les récréations.',
            { tone: 'success' },
          );
        },
        fail: (text) => {
          this.sending.set(false);
          this.problem.set(text);
        },
      },
    );
  }

  protected chooseAudience(audience: Audience | null) {
    if (audience) this.audience.set(audience);
  }

  protected write(kind: LimitKind, change: Partial<Field>) {
    const key = keyOf(this.audience(), kind);
    this.fields.update((fields) => ({
      ...fields,
      [key]: { ...fields[key], ...change },
    }));
  }

  protected reset() {
    this.fields.set(this.origin());
    this.problem.set('');
  }

  protected save() {
    const [fields, origin] = [this.fields(), this.origin()];
    const changed = AUDIENCES.map(({ value }) => value).filter((audience) =>
      LIMITS.some(({ kind }) => {
        const key = keyOf(audience, kind);
        return !isSame(fields[key], origin[key]);
      }),
    );
    this.problem.set('');
    this.sending.set(true);
    for (const audience of changed)
      this.store.sendLimits(audience, [], this.valuesOf(audience, fields), {
        done: () => {
          if (audience !== changed.at(-1)) return;
          this.sending.set(false);
          this.toaster.show('Limites enregistrées.', { tone: 'success' });
        },
        fail: (text) => {
          this.sending.set(false);
          this.problem.set(text);
        },
      });
  }

  private valuesOf(audience: Audience, fields: Fields) {
    return LIMITS.flatMap(({ kind, unit }) => {
      const { text, degree } = fields[keyOf(audience, kind)];
      const value = readValue(unit, text) ?? null;
      return value === null
        ? []
        : [{ kind, value, isRequired: degree === 'required' }];
    });
  }

  /** Those who have the same value are named together */
  private exceptionsTo(kind: LimitKind) {
    const values = new Map<string, Named[]>();
    for (const limit of this.limits()) {
      const id = limit.teacherId ?? limit.groupId;
      if (limit.kind !== kind || limit.audience !== this.audience() || !id)
        continue;
      const target = this.store.targets().find((one) => one.id === id);
      const text = sayLimit(limit);
      if (target) values.set(text, [...(values.get(text) ?? []), target]);
    }
    return [...values].map(([text, targets]) => ({ text, targets }));
  }
}
