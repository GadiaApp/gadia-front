import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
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

import { DEGREES, Gap, GAPS, readValue, SubjectLimit } from './rule-texts';
import { RulesStore } from './rules-store';

type RuleKind = 'lessons' | 'minutes' | 'lifted' | Gap['kind'];

const KINDS: { value: RuleKind; label: string }[] = [
  { value: 'lessons', label: 'Nombre de cours par jour, au plus' },
  { value: 'minutes', label: 'Heures par jour, au plus' },
  { value: 'lifted', label: 'Aucune limite par jour, pour une classe' },
  ...GAPS.map(({ kind, label }) => ({ value: kind, label })),
];
const PER_DAY: RuleKind[] = ['lessons', 'minutes', 'lifted'];
const MOST_LESSONS = 20;

/**
 * Adds a rule about subjects: how much of them in a day, or what to keep between two of them.
 */
@Component({
  selector: 'gadia-subject-rule-drawer',
  imports: [
    AeBanner,
    AeButton,
    AeField,
    AeFooter,
    AeInput,
    AeModal,
    AePickMany,
  ],
  templateUrl: './subject-rule-drawer.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubjectRuleDrawer {
  private readonly store = inject(RulesStore);
  private readonly toaster = inject(AeToaster);
  protected readonly kinds = KINDS;
  protected readonly degrees = DEGREES;

  readonly closed = output<void>();

  protected readonly kind = signal<RuleKind>('lessons');
  protected readonly count = signal('1');
  protected readonly subjectIds = signal<string[]>([]);
  protected readonly groupId = signal('');
  protected readonly firstId = signal('');
  protected readonly secondId = signal('');
  protected readonly degree = signal('wished');
  protected readonly sending = signal(false);
  protected readonly problem = signal('');

  protected readonly subjects = computed(() =>
    this.store.subjects().filter(({ isActive }) => isActive),
  );
  protected readonly subjectChoices = computed(() =>
    this.subjects().map(({ id, name }) => ({ id, name, hint: '' })),
  );
  protected readonly classes = computed(() =>
    this.store.targets().filter(({ isClass }) => isClass),
  );
  protected readonly isPerDay = computed(() => PER_DAY.includes(this.kind()));
  protected readonly isOrdered = computed(
    () => this.kind() === 'before' || this.kind() === 'no_follow',
  );
  private readonly value = computed(() => {
    if (this.kind() === 'lifted') return null;
    if (this.kind() === 'minutes') return readValue('hours', this.count());
    const count = Number(this.count());
    return Number.isInteger(count) && count > 0 && count <= MOST_LESSONS
      ? count
      : undefined;
  });
  protected readonly isCountWrong = computed(
    () =>
      this.kind() !== 'lifted' &&
      (this.value() === undefined || this.value() === null),
  );
  protected readonly isReady = computed(() => {
    if (!this.isPerDay())
      return (
        !!this.firstId() &&
        !!this.secondId() &&
        this.firstId() !== this.secondId()
      );
    const hasClass = this.kind() !== 'lifted' || !!this.groupId();
    return hasClass && this.subjectIds().length > 0 && !this.isCountWrong();
  });

  protected chooseKind(kind: string) {
    this.kind.set(kind as RuleKind);
  }

  protected add() {
    const { subjectLimits, gaps } = this.store.rules()!;
    const isRequired = this.degree() === 'required';
    const rules = this.isPerDay()
      ? { limits: this.withLimits(subjectLimits, isRequired), gaps }
      : {
          limits: subjectLimits,
          gaps: [
            ...gaps,
            {
              subjectId: this.firstId(),
              otherSubjectId: this.secondId(),
              kind: this.kind() as Gap['kind'],
              isRequired,
            },
          ],
        };
    this.problem.set('');
    this.sending.set(true);
    this.store.sendSubjects(rules, {
      done: () => {
        this.toaster.show('Règle ajoutée.', { tone: 'success' });
        this.closed.emit();
      },
      fail: (text) => {
        this.sending.set(false);
        this.problem.set(text);
      },
    });
  }

  /**
   * A subject has one line for the school and one for each class: a number of lessons and a
   * number of hours stand together on it.
   */
  private withLimits(
    former: SubjectLimit[],
    isRequired: boolean,
  ): SubjectLimit[] {
    const groupId = this.groupId() || null;
    const value = this.value() ?? null;
    const isSame = (one: SubjectLimit, subjectId: string) =>
      one.subjectId === subjectId && one.groupId === groupId;
    const added = this.subjectIds().map((subjectId) => {
      const own = former.find((one) => isSame(one, subjectId));
      const kept = {
        dayLessons: own?.dayLessons ?? null,
        dayMinutes: own?.dayMinutes ?? null,
      };
      switch (this.kind()) {
        case 'lessons':
          kept.dayLessons = value;
          break;
        case 'minutes':
          kept.dayMinutes = value;
          break;
        default:
          kept.dayLessons = null;
          kept.dayMinutes = null;
      }
      return { subjectId, groupId, ...kept, isRequired };
    });
    const others = former.filter(
      (one) => !this.subjectIds().some((id) => isSame(one, id)),
    );
    return [...others, ...added];
  }
}
