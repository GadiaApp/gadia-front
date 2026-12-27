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
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeBreadcrumbs,
  AeButton,
  AeCell,
  AeDataTable,
  AeEmptyState,
  AeField,
  AeInlineQuestion,
  AeInput,
  AeSegmentedControl,
  AeSkeletonRows,
  AeStrip,
  AeToaster,
  TableColumn,
} from '@gadia/aether-ui';
import {
  AeAfter,
  AeBefore,
  AeGridCompare,
  AeTimetable,
  TimetableCourse,
} from '@gadia/aether-ui/timetable';
import { forkJoin } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { formatClock } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';
import { counted } from '@shared/texts';

import { describeGrid, lessonsInConflict, listCourses } from './board-view';
import { CalculationStore } from './calculation-store';
import { CalculationResult } from './calculation-texts';
import { isUnderWay } from './calculation-view';
import {
  boardWith,
  describeChanges,
  describeGap,
  marksOf,
  writeNumber,
} from './comparison-view';
import { DraftList } from './draft-list';
import {
  Board,
  Choices,
  DraftBook,
  Issue,
  Slot,
  writePlace,
} from './draft-texts';

type OwnerKind = 'class' | 'teacher';

/** What the page reads once, then shows from every side */
interface Comparison {
  result: CalculationResult;
  board: Board;
  choices: Choices;
  slots: Slot[];
}

const SCHOOL_COLUMNS: TableColumn[] = [
  { key: 'name', label: 'Toute l’école', width: '40%' },
  { key: 'before', label: 'Actuelle', width: '20%' },
  { key: 'after', label: 'Proposition', width: '20%' },
  { key: 'gap', label: 'Différence', width: '20%' },
];

/** Shown at first, before the person asks for all of them */
const FIRST = 10;

const HOUR_HEIGHT = 56;

/**
 * The draft as it is, next to the timetable that the solver found. All the numbers come from
 * Gadia, with all its rules. Nothing is published from here.
 */
@Component({
  selector: 'gadia-comparison',
  imports: [
    AeActions,
    AeAfter,
    AeBanner,
    AeBefore,
    AeBreadcrumbs,
    AeButton,
    AeCell,
    AeDataTable,
    AeEmptyState,
    AeField,
    AeGridCompare,
    AeInlineQuestion,
    AeInput,
    AeSegmentedControl,
    AeSkeletonRows,
    AeStrip,
    AeTimetable,
    PageLayout,
    RouterLink,
  ],
  providers: [DraftList, CalculationStore],
  templateUrl: './comparison.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonPage {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly toaster = inject(AeToaster);
  protected readonly list = inject(DraftList);
  protected readonly store = inject(CalculationStore);
  protected readonly hourHeight = HOUR_HEIGHT;
  protected readonly schoolColumns = SCHOOL_COLUMNS;
  protected readonly views = [
    { value: 'class' as const, label: 'Par classe' },
    { value: 'teacher' as const, label: 'Par professeur' },
  ];
  protected readonly path = [
    { label: 'Construire', link: '/emploi-du-temps/construire' },
    {
      label: 'Calcul automatique',
      link: '/emploi-du-temps/construire/calcul',
    },
    { label: 'Comparer' },
  ];

  readonly annee = input<string>();
  readonly version = input<string>();

  protected readonly draft = this.list.draft;
  protected readonly shown = signal<Comparison | null>(null);
  protected readonly problem = signal('');

  /** Nothing to compare: never calculated, still under way, accepted or given up */
  protected readonly isMissing = computed(() => {
    if (this.list.versions() && !this.draft()) return true;
    const last = this.store.last();
    return this.store.isReady() && !last?.canBeAccepted;
  });
  protected readonly missingText = computed(() => {
    const last = this.store.last();
    return last && isUnderWay(last)
      ? 'Le calcul n’est pas terminé.'
      : 'Aucune grille n’attend votre réponse.';
  });

  private readonly before = computed(() => {
    const shown = this.shown();
    return shown && new DraftBook(shown.board, shown.choices);
  });
  private readonly after = computed(() => {
    const shown = this.shown();
    return (
      shown &&
      new DraftBook(boardWith(shown.board, shown.result.lessons), shown.choices)
    );
  });
  private readonly marks = computed(() => {
    const shown = this.shown();
    return shown
      ? marksOf(shown.board, shown.result.lessons)
      : new Map<string, never>();
  });

  protected readonly detail = computed(() => {
    const [shown, last] = [this.shown(), this.store.last()];
    if (!shown || !last) return '';
    const end = last.endedAt ? formatClock(last.endedAt) : '';
    const total = shown.board.lessons.length;
    const { placedCount } = shown.result.after;
    const placed =
      placedCount === total
        ? 'Toutes les séances ont une place.'
        : `${placedCount} séances sur ${total} ont une place.`;
    return `Calcul terminé à ${end}. ${placed}`;
  });
  protected readonly changes = computed(() => {
    const shown = this.shown();
    return shown ? describeChanges(shown.result.changes) : '';
  });

  protected readonly schoolRows = computed(() => {
    const result = this.shown()?.result;
    if (!result) return [];
    const { before, after, movedCount } = result;
    const row = (name: string, first: number, second: number) => ({
      id: name,
      name,
      before: writeNumber(first),
      after: writeNumber(second),
      gap: describeGap(first, second),
    });
    return [
      row('Séances placées', before.placedCount, after.placedCount),
      {
        id: 'moved',
        name: 'Séances qui changent',
        before: '',
        after: writeNumber(movedCount),
        gap: '',
      },
      row(
        'Heures vides d’un élève, par semaine',
        before.pupilGaps,
        after.pupilGaps,
      ),
      row(
        'Heures vides d’un professeur, par semaine',
        before.teacherGaps,
        after.teacherGaps,
      ),
      row(
        'Jours de présence d’un professeur',
        before.teacherDays,
        after.teacherDays,
      ),
      row('Conflits', before.issues.conflict, after.issues.conflict),
      row(
        'Règles non respectées',
        before.issues.required,
        after.issues.required,
      ),
      row('Souhaits non suivis', before.issues.wished, after.issues.wished),
    ];
  });

  protected readonly by = signal<OwnerKind>('class');
  protected readonly isWhole = linkedSignal({
    source: this.by,
    computation: () => false,
  });
  protected readonly owners = computed(() => {
    const [shown, book] = [this.shown(), this.before()];
    if (!shown || !book) return [];
    const isClass = this.by() === 'class';
    const { classes, teachers } = shown.result;
    return (isClass ? classes : teachers)
      .map(({ id, movedCount, before, after }) => ({
        id,
        name: isClass ? book.groupName(id) : book.personName(id),
        moved: movedCount,
        gaps: `${writeNumber(before.gaps)} → ${writeNumber(after.gaps)}`,
        days: `${writeNumber(before.days)} → ${writeNumber(after.days)}`,
      }))
      .sort(
        (first, second) =>
          second.moved - first.moved ||
          first.name.localeCompare(second.name, 'fr', { numeric: true }),
      );
  });
  protected readonly shownOwners = computed(() =>
    this.owners().slice(0, this.isWhole() ? undefined : FIRST),
  );
  protected readonly ownerColumns = computed<TableColumn[]>(() => [
    {
      key: 'name',
      label: this.by() === 'class' ? 'Classe' : 'Professeur',
      width: '34%',
    },
    { key: 'moved', label: 'Changent', width: '20%' },
    { key: 'gaps', label: 'Heures vides', width: '23%' },
    { key: 'days', label: 'Jours de cours', width: '23%' },
  ]);

  /** At first, the one with the most changes: that is where to look */
  protected readonly ownerId = linkedSignal(() => this.owners()[0]?.id ?? '');
  protected readonly ownerName = computed(
    () => this.owners().find(({ id }) => id === this.ownerId())?.name ?? '',
  );
  protected readonly grid = computed(() =>
    describeGrid(this.shown()?.slots ?? []),
  );
  protected readonly coursesBefore = computed(() =>
    this.listOwn(this.before(), []),
  );
  protected readonly coursesAfter = computed(() =>
    this.listOwn(this.after(), this.shown()?.result.issues ?? []).map(
      (course) => {
        const mark = this.marks().get(course.id!);
        return mark
          ? { ...course, marks: [...(course.marks ?? []), mark] }
          : course;
      },
    ),
  );

  /** What Gadia finds against the proposal, the most serious first */
  protected readonly issues = computed(() => {
    const [shown, book] = [this.shown(), this.after()];
    if (!shown || !book) return [];
    const kept = shown.result.issues.filter(({ level }) => level !== 'wished');
    const texts = kept
      .sort(
        (first, second) =>
          Number(second.level === 'conflict') -
          Number(first.level === 'conflict'),
      )
      .map((issue) => this.describeIssue(issue, book));
    const crowded = shown.result.crowdedLessonIds.flatMap((id) => {
      const lesson = book.lessons.get(id);
      return lesson
        ? [
            {
              reason: 'La salle est trop petite.',
              detail: book.nameOf(lesson),
            },
          ]
        : [];
    });
    const read = new Map(
      [...texts, ...crowded].map((one) => [`${one.reason} ${one.detail}`, one]),
    );
    return [...read.values()];
  });
  protected readonly areIssuesWhole = signal(false);
  protected readonly shownIssues = computed(() =>
    this.issues().slice(0, this.areIssuesWhole() ? undefined : FIRST),
  );
  protected readonly issuesText = computed(() => {
    const count = this.issues().length;
    return count
      ? counted(count, 'point à revoir', 'points à revoir')
      : 'Toutes les règles de Gadia sont respectées';
  });

  protected readonly name = linkedSignal(() => {
    const draft = this.draft();
    return draft ? `${draft.name}, calculé` : '';
  });
  protected readonly isRemoving = signal(false);

  constructor() {
    this.list.follow(this.annee, this.version);
    effect(() => {
      const id = this.list.draftId();
      if (id) untracked(() => this.store.open(id));
    });
    effect((onCleanup) => {
      const last = this.store.last();
      const id = last?.canBeAccepted ? last.id : '';
      const pending = untracked(() => (id ? this.read(id) : undefined));
      onCleanup(() => pending?.unsubscribe());
    });
  }

  protected retry() {
    const last = this.store.last();
    if (!this.draft()) this.list.load();
    else if (last?.canBeAccepted) this.read(last.id);
    else this.store.load();
  }

  protected accept() {
    const name = this.name().trim();
    if (!name) return;
    this.store.accept(name, (id) => {
      this.toaster.show(`Brouillon créé : ${name}.`, { tone: 'success' });
      void this.router.navigate(['/emploi-du-temps/construire'], {
        queryParams: { version: id },
        queryParamsHandling: 'merge',
      });
    });
  }

  protected remove() {
    this.store.remove(() => {
      this.toaster.show('Grille abandonnée. Votre brouillon n’a pas changé.');
      void this.router.navigate(['/emploi-du-temps/construire'], {
        queryParamsHandling: 'preserve',
      });
    });
  }

  private listOwn(book: DraftBook | null, issues: Issue[]): TimetableCourse[] {
    const id = this.ownerId();
    if (!book || !id) return [];
    return listCourses(book, {
      owner: { kind: this.by(), id },
      weekdays: this.grid().weekdays,
      selectedIds: [],
      inConflict: lessonsInConflict(issues),
      exchanges: null,
    });
  }

  private describeIssue(issue: Issue, book: DraftBook) {
    const [own] = issue.lessonIds;
    const lesson = book.lessons.get(own);
    const place =
      lesson?.weekday && lesson.startMinute !== null
        ? writePlace({
            weekday: lesson.weekday,
            startMinute: lesson.startMinute,
          }).toLowerCase()
        : '';
    return {
      reason: book.describe(issue, own ? [own] : []),
      detail: [lesson && book.nameOf(lesson), place].filter(Boolean).join(', '),
    };
  }

  private read(id: string) {
    const { id: draftId } = this.draft()!;
    this.problem.set('');
    return forkJoin({
      result: this.api.call('calculations.result', { params: { id } }),
      board: this.api.call('lessons.index', { params: { id: draftId } }),
      choices: this.api.call('schedules.choices'),
      hours: this.api.call('school_hours.slots', {
        params: { id: this.list.year()!.id },
      }),
    }).subscribe({
      next: ({ hours, ...read }) =>
        this.shown.set({ ...read, slots: hours.slots }),
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }
}
