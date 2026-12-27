import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeIconButton,
  AeInlineQuestion,
  AeInput,
  AeLine,
  AeLines,
  AeLineText,
  AeSegmentedControl,
  AeToaster,
} from '@gadia/aether-ui';
import {
  AeAvailabilityGrid,
  Degree,
  Unavailability,
} from '@gadia/aether-ui/timetable';

import { counted } from '@shared/texts';

import { Issue } from '../building/draft-texts';
import { ApplyHoursDrawer } from './apply-hours-drawer';
import { BrokenLessons } from './broken-lessons';
import { fromCells, HoursRule, inWeekOrder, toCells } from './hours-plan';
import { HoursList } from './hours-list';
import { sayException } from './rule-texts';
import { Named, RulesStore, TargetKind } from './rules-store';

const KINDS: { value: TargetKind; label: string }[] = [
  { value: 'teacher', label: 'Professeur' },
  { value: 'group', label: 'Classe' },
  { value: 'room', label: 'Salle' },
];
const VIEWS = [
  { value: 'grid', label: 'Grille' },
  { value: 'list', label: 'Liste' },
];
const WEEKS = [
  { value: 'all', label: 'Toutes les semaines' },
  { value: 'A', label: 'Semaine A' },
  { value: 'B', label: 'Semaine B' },
];

/** How the address of the build page names each kind */
const VIEW_NAMES = { teacher: 'professeur', group: 'classe', room: 'salle' };

const FOLLOWERS: Record<TargetKind, { some: string; none: string }> = {
  teacher: {
    some: 'Ces professeurs ont leurs propres règles.',
    none: 'Tous les professeurs suivent les règles de l’école.',
  },
  group: {
    some: 'Ces classes et ces groupes ont leurs propres règles.',
    none: 'Toutes les classes suivent les règles de l’école.',
  },
  room: {
    some: 'Ces salles ne sont pas toujours libres.',
    none: 'Toutes les salles sont libres toute la semaine.',
  },
};

/**
 * When a teacher, a class or a room is not available. What is painted is saved by itself.
 */
@Component({
  selector: 'gadia-hours-tab',
  imports: [
    AeActions,
    AeAvailabilityGrid,
    AeBanner,
    AeButton,
    AeIconButton,
    AeInlineQuestion,
    AeInput,
    AeLine,
    AeLines,
    AeLineText,
    AeSegmentedControl,
    ApplyHoursDrawer,
    BrokenLessons,
    HoursList,
  ],
  templateUrl: './hours-tab.html',
  host: { class: 'flex flex-col gap-5' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HoursTab {
  protected readonly store = inject(RulesStore);
  private readonly toaster = inject(AeToaster);
  protected readonly kinds = KINDS;
  protected readonly views = VIEWS;
  protected readonly weekChoices = WEEKS;
  protected readonly codes: Issue['code'][] = ['unavailable'];

  readonly canChange = input(true);

  protected readonly kind = signal<TargetKind>('teacher');
  private readonly askedIds = signal<Partial<Record<TargetKind, string>>>({});
  protected readonly view = signal('grid');
  protected readonly weeks = signal('all');
  protected readonly degree = signal<Degree | null>('required');
  protected readonly isApplying = signal(false);
  protected readonly removing = signal('');

  private readonly same = computed(() =>
    this.store.targets().filter(({ kind }) => kind === this.kind()),
  );
  protected readonly parts = computed(() => {
    const same = this.same();
    if (this.kind() !== 'group') return [{ label: '', targets: same }];
    return [
      { label: 'Classes', targets: same.filter(({ isClass }) => isClass) },
      { label: 'Groupes', targets: same.filter(({ isClass }) => !isClass) },
    ].filter(({ targets }) => targets.length);
  });
  protected readonly target = computed(() => {
    const ordered = this.parts().flatMap(({ targets }) => targets);
    const asked = this.askedIds()[this.kind()];
    return (
      ordered.find(({ id }) => id === asked) ??
      ordered.find(({ canHave }) => canHave) ??
      ordered.at(0) ??
      null
    );
  });

  protected readonly rules = computed(() => {
    const target = this.target();
    return target ? inWeekOrder(this.store.hoursOf(target)) : [];
  });
  protected readonly grid = this.store.grid;
  private readonly plan = computed(() => toCells(this.rules(), this.grid()));
  protected readonly cells = computed(() => this.plan().cells);
  protected readonly hidden = computed(() => {
    const count = this.plan().others.length;
    if (!count) return '';
    return count > 1
      ? `${count} autres indisponibilités ne tombent pas juste sur les cours : elles sont dans la liste.`
      : 'Une autre indisponibilité ne tombe pas juste sur les cours : elle est dans la liste.';
  });
  protected readonly week = computed(() => {
    const week = this.weeks();
    return week === 'A' || week === 'B' ? week : undefined;
  });
  protected readonly buildQuery = computed(() => ({
    par: VIEW_NAMES[this.kind()],
    qui: this.target()?.id ?? '',
  }));

  protected readonly followers = computed(() => FOLLOWERS[this.kind()]);
  protected readonly exceptions = computed(() => {
    const limits = this.store.rules()?.limits ?? [];
    return this.same().flatMap((target) => {
      const own = limits.filter(
        ({ teacherId, groupId }) => (teacherId ?? groupId) === target.id,
      );
      const text = sayException(this.store.hoursOf(target), own);
      return text ? [{ target, text, hasLimits: own.length > 0 }] : [];
    });
  });
  protected readonly exceptionCount = computed(() =>
    counted(this.exceptions().length, 'exception'),
  );

  protected choose(id: string) {
    this.store.flush();
    this.removing.set('');
    this.askedIds.update((ids) => ({ ...ids, [this.kind()]: id }));
  }

  protected chooseKind(kind: TargetKind | null) {
    this.store.flush();
    this.removing.set('');
    if (kind) this.kind.set(kind);
  }

  protected paint(cells: Unavailability[]) {
    this.write([...fromCells(cells, this.grid()), ...this.plan().others]);
  }

  protected write(rules: HoursRule[]) {
    this.store.editHours(this.target()!, inWeekOrder(rules));
  }

  /** The hours and the limits of a target, so that it follows the school again */
  protected remove(target: Named, hasLimits: boolean) {
    const fail = (text: string) => this.store.problem.set(text);
    const done = () => {
      this.removing.set('');
      this.toaster.show(`Les règles propres à ${target.name} sont retirées.`, {
        tone: 'success',
      });
    };
    this.store.flush();
    this.store.sendHours(target.kind, [target.id], [], {
      done: hasLimits ? () => undefined : done,
      fail,
    });
    if (hasLimits)
      this.store.sendLimits(
        target.kind === 'teacher' ? 'teacher' : 'class',
        [target.id],
        [],
        { done, fail },
      );
  }
}
