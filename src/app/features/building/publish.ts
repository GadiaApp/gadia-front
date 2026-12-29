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
  AeCheckbox,
  AeDataTable,
  AeEmptyState,
  AeField,
  AeInput,
  AeSkeletonRows,
  AeToaster,
  TableColumn,
} from '@gadia/aether-ui';
import { AeCheckStep, AeNotifyBlock } from '@gadia/aether-ui/timetable';
import { forkJoin, Observable } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { formatDay, formatMoment } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';
import { nameOf } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import {
  fullDay,
  momentOf,
  writeMinute,
  writeMoment,
} from '../timetable/schedule';
import { DraftList } from './draft-list';
import { DraftBook, writePlace } from './draft-texts';

type Report = Response<'publications.check'>;
type Conflict = Report['issues'][number];
type Difference = NonNullable<Report['differences']>['lessons'][number];
type RealChange = Report['keptChanges'][number];

const DIFFERENCES = {
  added: 'Ajoutée',
  removed: 'Retirée',
  moved: 'Déplacée',
  changed: 'Modifiée',
};
const COLUMNS: TableColumn[] = [
  { key: 'groups', label: 'Classe', width: '18%' },
  { key: 'subject', label: 'Matière', width: '24%' },
  { key: 'change', label: 'Changement', width: '16%' },
  { key: 'when', label: 'Quand', width: '42%' },
];

/** Shown at first, before the person asks for all of them */
const FIRST = 8;

/** Codes that a person can accept, case by case */
const ACCEPTED = ['teacher_busy', 'pupils_busy', 'room_busy'] as const;
type AcceptedCode = (typeof ACCEPTED)[number];
const isAcceptable = (code: string): code is AcceptedCode =>
  (ACCEPTED as readonly string[]).includes(code);

/**
 * What a person checks before a draft becomes the timetable of everybody.
 */
@Component({
  selector: 'gadia-publish',
  imports: [
    AeActions,
    AeBanner,
    AeBreadcrumbs,
    AeButton,
    AeCell,
    AeCheckbox,
    AeCheckStep,
    AeDataTable,
    AeEmptyState,
    AeField,
    AeInput,
    AeNotifyBlock,
    AeSkeletonRows,
    PageLayout,
    RouterLink,
  ],
  providers: [DraftList],
  templateUrl: './publish.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Publish {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly toaster = inject(AeToaster);
  protected readonly list = inject(DraftList);
  protected readonly counted = counted;
  protected readonly formatDay = formatDay;
  protected readonly formatMoment = formatMoment;
  protected readonly nameOf = nameOf;
  protected readonly columns = COLUMNS;
  protected readonly path = [
    { label: 'Construire', link: '/emploi-du-temps/construire' },
    { label: 'Publier' },
  ];

  readonly annee = input<string>();
  readonly version = input<string>();

  protected readonly year = this.list.year;
  protected readonly draft = this.list.draft;
  protected readonly isMissing = computed(
    () => this.list.versions() !== null && !this.draft() && !this.done(),
  );

  /** Null while it is being read, or when the API refuses to check */
  protected readonly report = signal<Report | null>(null);
  private readonly book = signal<DraftBook | null>(null);
  protected readonly problem = signal('');
  protected readonly sending = signal(false);

  /** The name of the version and its first day, once it is published */
  protected readonly done = signal<{ name: string; startsOn: string } | null>(
    null,
  );
  protected readonly acceptsUnplaced = linkedSignal({
    source: () => this.report()?.unplacedIds.join(),
    computation: () => false,
  });
  protected readonly acceptsLosses = linkedSignal({
    source: () =>
      this.report()
        ?.lostChanges.map((one) => one.occurrenceId)
        .join(),
    computation: () => false,
  });
  protected readonly isWhole = signal(false);

  /** In the evening and at the weekend, families only see it the next working morning */
  protected readonly isUrgent = signal(false);
  protected readonly seenAt = computed(() => {
    const shownAt = this.report()?.shownAt;
    return shownAt ? writeMoment(shownAt, momentOf(new Date())) : undefined;
  });

  protected readonly conflicts = computed(() =>
    (this.report()?.issues ?? []).filter(({ level }) => level === 'conflict'),
  );
  protected readonly openConflicts = computed(() =>
    this.conflicts().filter(({ agreement }) => !agreement),
  );
  protected readonly broken = computed(() =>
    (this.report()?.issues ?? []).filter(({ level }) => level === 'required'),
  );
  protected readonly unplaced = computed(
    () => this.report()?.unplacedIds.length ?? 0,
  );

  /** Everything that was changed by hand, those that need a look first */
  protected readonly handChanges = computed(() => {
    const report = this.report();
    if (!report) return null;
    const troubled = new Set(
      report.troubledChanges.map(({ occurrenceId }) => occurrenceId),
    );
    return {
      lost: report.lostChanges,
      troubled: report.troubledChanges,
      kept: report.keptChanges.filter(
        ({ occurrenceId }) => !troubled.has(occurrenceId),
      ),
    };
  });

  protected readonly differences = computed(() => {
    const [found, book] = [this.report()?.differences, this.book()];
    if (!found || !book) return [];
    return found.lessons.map((one, index) => ({
      id: String(index),
      groups: listed(one.groupIds.map((id) => book.groupName(id))),
      subject: book.subjectOf(one.courseId),
      change: DIFFERENCES[one.kind],
      when: this.describeMove(one, book),
    }));
  });
  protected readonly shownDifferences = computed(() =>
    this.differences().slice(0, this.isWhole() ? undefined : FIRST),
  );
  protected readonly differenceText = computed(() => {
    const found = this.report()?.differences;
    if (!found) return '';
    const texts = {
      added: 'séance ajoutée',
      removed: 'séance retirée',
      moved: 'séance déplacée',
      changed: 'séance modifiée',
    };
    const changes = Object.entries(texts).flatMap(([kind, one]) => {
      const count = found.lessons.filter((lesson) => lesson.kind === kind);
      const many = one.split(' ').join('s ') + 's';
      return count.length ? [counted(count.length, one, many)] : [];
    });
    return changes.length ? `${listed(changes)}.` : 'Aucun cours ne change.';
  });
  protected readonly peopleText = computed(() => {
    const found = this.report()?.differences;
    if (!found?.lessons.length) return '';
    return `Cela concerne ${counted(found.pupilCount, 'élève')} et ${counted(found.teacherCount, 'professeur')}.`;
  });

  /** Why the button is not ready yet */
  protected readonly missing = computed(() => {
    const report = this.report();
    if (!report) return [];
    return [
      ...(this.openConflicts().length
        ? ['corrigez ou acceptez chaque conflit']
        : []),
      ...(this.unplaced() && !this.acceptsUnplaced()
        ? ['placez les séances qui restent, ou acceptez de publier sans elles']
        : []),
      ...(report.lostChanges.length && !this.acceptsLosses()
        ? ['regardez les changements qui seront perdus']
        : []),
    ];
  });

  constructor() {
    this.list.follow(this.annee, this.version);
    effect((onCleanup) => {
      const id = this.list.draftId();
      const pending = untracked(() => (id ? this.check() : undefined));
      onCleanup(() => pending?.unsubscribe());
    });
  }

  protected retry() {
    if (this.draft()) this.check();
    else this.list.load();
  }

  protected saveDates(startsOn: string, endsOn: string) {
    const { id, version } = this.draft()!;
    this.send(
      this.api.call('timetables.update', {
        params: { id },
        body: { version, startsOn, endsOn },
      }),
      () => {
        this.toaster.show('Dates enregistrées.', { tone: 'success' });
        this.list.load();
      },
    );
  }

  protected accept({ code, targetId, lessonIds }: Conflict) {
    if (!isAcceptable(code)) return;
    const conflicts = [{ code, targetId, lessonIds }];
    this.send(
      this.api.call('publications.accept', {
        params: { id: this.draft()!.id },
        body: { conflicts },
      }),
      () => this.check(),
    );
  }

  protected withdraw(id: string) {
    this.send(this.api.call('publications.withdraw', { params: { id } }), () =>
      this.check(),
    );
  }

  protected publish() {
    const [draft, report] = [this.draft(), this.report()];
    if (!draft || !report || this.missing().length) return;
    this.send(
      this.api.call('publications.publish', {
        params: { id: draft.id },
        body: { digest: report.digest, isUrgent: this.isUrgent() },
      }),
      () => this.done.set({ name: draft.name, startsOn: report.startsOn }),
    );
  }

  protected canAccept = ({ code }: Conflict) => isAcceptable(code);

  protected describeConflict(issue: Conflict) {
    const book = this.book()!;
    const [first] = issue.lessonIds;
    const lessons = issue.lessonIds.flatMap((id) => book.lessons.get(id) ?? []);
    const [lesson] = lessons;
    const place =
      lesson?.weekday && lesson.startMinute !== null
        ? writePlace({
            weekday: lesson.weekday,
            startMinute: lesson.startMinute,
          })
        : '';
    return {
      reason: book.describe(issue, first ? [first] : []),
      detail: [place, ...lessons.map((one) => book.nameOf(one))]
        .filter(Boolean)
        .join(' · '),
    };
  }

  /** The class where the lesson can be seen on the grid */
  protected addressOf({ lessonIds }: Conflict) {
    const book = this.book()!;
    const lesson = book.lessons.get(lessonIds[0]);
    return {
      version: this.draft()?.id,
      par: 'classe',
      qui: lesson && book.classIdsOf(lesson).at(0),
      seance: lesson?.id,
    };
  }

  protected describeChange(one: RealChange) {
    const what = one.isCancelled
      ? 'annulé'
      : one.isMoved
        ? 'déplacé'
        : 'modifié';
    const { courseId, title } = one;
    const name = courseId
      ? `${this.book()!.subjectOf(courseId)}, ${this.book()!.courseGroups(courseId)}`
      : `${title}, cours ajouté`;
    const when = `${fullDay(one.heldOn).toLowerCase()} à ${writeMinute(one.startMinute)}`;
    return `${name}, ${when} : ${what}`;
  }

  protected describeReplaced({ name, endsOn }: Report['replaced'][number]) {
    return endsOn
      ? `${name} reste en place jusqu’au ${formatDay(endsOn)}.`
      : `${name} est entièrement remplacée.`;
  }

  protected prepareNext() {
    void this.router.navigate(['/emploi-du-temps/construire'], {
      queryParams: { annee: this.annee() ?? null },
    });
  }

  private describeMove({ before, after }: Difference, book: DraftBook) {
    const write = (place: NonNullable<Difference['before']>) =>
      [
        writePlace(place),
        place.week && `semaine ${place.week.toUpperCase()}`,
        place.roomIds.map(book.roomName).join(', '),
      ]
        .filter(Boolean)
        .join(', ');
    return [before && write(before), after && write(after)]
      .filter(Boolean)
      .join(' → ');
  }

  private check() {
    const params = { id: this.draft()!.id };
    this.problem.set('');
    return forkJoin({
      board: this.api.call('lessons.index', { params }),
      choices: this.api.call('schedules.choices'),
      report: this.api.call('publications.check', { params }),
    }).subscribe({
      next: ({ board, choices, report }) => {
        this.book.set(new DraftBook(board, choices));
        this.report.set(report);
      },
      error: (failure: ApiFailure) => {
        this.report.set(null);
        this.problem.set(describeFailure(failure));
      },
    });
  }

  private send(call: Observable<unknown>, done: () => void) {
    if (this.sending()) return;
    this.sending.set(true);
    call.subscribe({
      next: () => {
        this.sending.set(false);
        done();
      },
      error: (failure: ApiFailure) => {
        this.sending.set(false);
        if (failure.code !== 'E_CHANGED_MEANWHILE') {
          this.toaster.show(describeFailure(failure), { tone: 'danger' });
          return;
        }
        this.toaster.show(
          'Quelque chose a changé depuis la vérification. Relisez la page avant de continuer.',
          { tone: 'warning' },
        );
        this.list.load();
        this.check();
      },
    });
  }
}
