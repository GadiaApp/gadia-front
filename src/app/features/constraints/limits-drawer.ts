import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
  AeToaster,
} from '@gadia/aether-ui';
import { AePickMany } from '@gadia/aether-ui/timetable';

import { counted } from '@shared/texts';

import {
  Audience,
  DEGREES,
  LimitKind,
  LIMITS,
  readValue,
  sayLimit,
  writeValue,
} from './rule-texts';
import { Named, RulesStore } from './rules-store';

/** Follows the school, has another value, or no limit at all */
type Choice = 'school' | 'own' | 'none';

interface Answer {
  choice: Choice;
  text: string;
  degree: string;
}

/**
 * The limits of one teacher or class, or the same ones for several at once.
 */
@Component({
  selector: 'gadia-limits-drawer',
  imports: [
    AeBanner,
    AeButton,
    AeField,
    AeFooter,
    AeInput,
    AeModal,
    AePickMany,
  ],
  templateUrl: './limits-drawer.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LimitsDrawer {
  private readonly store = inject(RulesStore);
  private readonly toaster = inject(AeToaster);
  protected readonly degrees = DEGREES;

  readonly audience = input.required<Audience>();

  /** Null to choose them here */
  readonly target = input<Named | null>(null);
  readonly closed = output<void>();

  protected readonly chosen = signal<string[]>([]);
  protected readonly sending = signal(false);
  protected readonly problem = signal('');

  private readonly limits = computed(() =>
    (this.store.rules()?.limits ?? []).filter(
      ({ audience }) => audience === this.audience(),
    ),
  );
  protected readonly targets = computed(() =>
    this.store
      .targets()
      .filter(({ kind, isClass, canHave }) =>
        this.audience() === 'teacher'
          ? kind === 'teacher' && canHave
          : kind === 'group' && isClass,
      ),
  );
  protected readonly words = computed(() =>
    this.audience() === 'teacher'
      ? { one: 'professeur', many: 'professeurs', heading: 'Professeurs' }
      : { one: 'classe', many: 'classes', heading: 'Classes' },
  );
  private readonly ids = computed(() => {
    const target = this.target();
    return target ? [target.id] : this.chosen();
  });

  private readonly answers = linkedSignal(
    () =>
      new Map<LimitKind, Answer>(
        LIMITS.map(({ kind, unit }) => {
          const id = this.target()?.id;
          const own = this.limits().find(
            (one) =>
              one.kind === kind && id && (one.teacherId ?? one.groupId) === id,
          );
          const choice = !own ? 'school' : own.value === null ? 'none' : 'own';
          const degree = own?.isRequired === false ? 'wished' : 'required';
          return [
            kind,
            { choice, degree, text: writeValue(unit, own?.value ?? null) },
          ];
        }),
      ),
  );
  protected readonly rows = computed(() =>
    LIMITS.map(({ kind, label, unit }) => {
      const answer = this.answers().get(kind)!;
      const school = this.limits().find(
        (one) => one.kind === kind && !one.teacherId && !one.groupId,
      );
      return {
        kind,
        label,
        unit,
        ...answer,
        school: school
          ? `Comme l’école : ${sayLimit(school)}`
          : 'Comme l’école : sans limite',
        canLift: !!school || answer.choice === 'none',
        isWrong: answer.choice === 'own' && !readsWell(unit, answer.text),
      };
    }),
  );
  protected readonly isReady = computed(
    () => this.ids().length > 0 && !this.rows().some(({ isWrong }) => isWrong),
  );
  protected readonly consequence = computed(() => {
    const count = this.chosen().length;
    if (this.target() || !count) return '';
    const { one, many } = this.words();
    return `${counted(count, one, many)} ${count > 1 ? 'auront' : 'aura'} ces limites, à la place de ${count > 1 ? 'leurs' : 'ses'} exceptions actuelles.`;
  });

  protected write(kind: LimitKind, change: Partial<Answer>) {
    this.answers.update((answers) =>
      new Map(answers).set(kind, { ...answers.get(kind)!, ...change }),
    );
  }

  protected choose(kind: LimitKind, choice: string) {
    this.write(kind, { choice: choice as Choice });
  }

  protected save() {
    const limits = this.rows()
      .filter(({ choice }) => choice !== 'school')
      .map(({ kind, unit, choice, text, degree }) => ({
        kind,
        value: choice === 'none' ? null : readValue(unit, text)!,
        isRequired: degree === 'required',
      }));
    this.problem.set('');
    this.sending.set(true);
    this.store.sendLimits(this.audience(), this.ids(), limits, {
      done: () => {
        this.toaster.show('Exceptions enregistrées.', { tone: 'success' });
        this.closed.emit();
      },
      fail: (text) => {
        this.sending.set(false);
        this.problem.set(text);
      },
    });
  }
}

const readsWell = (...field: Parameters<typeof readValue>) =>
  typeof readValue(...field) === 'number';
