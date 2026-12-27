import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeField,
  AeIcon,
  AeInput,
  AeSegmentedControl,
  AeSkeletonRows,
  AeStrip,
  AeTag,
  AeToaster,
} from '@gadia/aether-ui';
import {
  AeCourseToPlace,
  AeRankedPlaces,
  AeTimetable,
  RankedPlace,
  TimetableCourse,
  TimetablePlace,
} from '@gadia/aether-ui/timetable';
import { forkJoin, of } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { PageLayout } from '@shared/page-layout';
import { nameOf } from '@shared/person-name';
import { counted, formatHours } from '@shared/texts';
import { YearSelect } from '@shared/year-select';

import {
  describeGrid,
  describePlace,
  lessonsInConflict,
  listCourses,
  listPlaces,
  listWaiting,
  offerRooms,
  rankExchanges,
  rankPlaces,
} from './board-view';
import { DraftList } from './draft-list';
import { DraftStore, Position, positionOf } from './draft-store';
import {
  Exchange,
  Issue,
  keyOf,
  Lesson,
  OwnerKind,
  Place,
  WeekOwner,
  writePlace,
} from './draft-texts';
import { RepairDrawer, RepairMove } from './repair-drawer';
import { VersionsDrawer } from './versions-drawer';

const VIEWS = [
  { value: 'classe', label: 'Classe' },
  { value: 'professeur', label: 'Professeur' },
  { value: 'salle', label: 'Salle' },
];
const KINDS: Record<string, OwnerKind> = {
  classe: 'class',
  professeur: 'teacher',
  salle: 'room',
};

/** Pixels for one hour: with a finger, half a lesson still needs 44 of them */
const HOUR = { mouse: 76, finger: 112 };

/**
 * Builds a draft by hand: the API says what is free, discouraged or impossible, and a person
 * chooses the place and the room.
 */
@Component({
  selector: 'gadia-build',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeCourseToPlace,
    AeEmptyState,
    AeField,
    AeIcon,
    AeInput,
    AeRankedPlaces,
    AeSegmentedControl,
    AeSkeletonRows,
    AeStrip,
    AeTag,
    AeTimetable,
    PageLayout,
    RepairDrawer,
    RouterLink,
    VersionsDrawer,
    YearSelect,
  ],
  providers: [DraftList, DraftStore],
  templateUrl: './build.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Build {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly toaster = inject(AeToaster);
  protected readonly list = inject(DraftList);
  protected readonly store = inject(DraftStore);
  private readonly abilities = inject(Abilities);
  protected readonly canSetHours = computed(() =>
    this.abilities.can('structure.manage'),
  );
  protected readonly views = VIEWS;
  protected readonly hourHeight = matchMedia('(pointer: coarse)').matches
    ? HOUR.finger
    : HOUR.mouse;
  protected readonly counted = counted;
  protected readonly formatHours = formatHours;

  readonly annee = input<string>();
  readonly version = input<string>();
  readonly par = input<string>();
  readonly qui = input<string>();

  /** The lesson to take in hand, when another page asks for it */
  readonly seance = input<string>();

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  protected readonly year = this.list.year;
  protected readonly versions = this.list.versions;
  protected readonly draft = this.list.draft;
  protected readonly isListOpen = signal(false);

  /** Without a solver, nothing here speaks of a calculation */
  protected readonly hasSolver = signal(false);
  protected readonly isRepairing = signal(false);
  protected readonly canRepair = computed(
    () =>
      this.hasSolver() &&
      (this.conflicts().length > 0 || this.waitingCount() > 0),
  );

  protected readonly by = computed(() =>
    this.par() && this.par()! in KINDS ? this.par()! : 'classe',
  );
  protected readonly owners = computed(() => {
    const choices = this.store.choices();
    if (!choices) return [];
    switch (KINDS[this.by()]) {
      case 'class':
        return choices.groups.filter(({ kind }) => kind === 'class');
      case 'teacher':
        return choices.teachers.map((one) => ({
          id: one.id,
          name: nameOf(one),
        }));
      default:
        return choices.rooms;
    }
  });
  protected readonly shownOwner = computed(() => {
    const owners = this.owners();
    return owners.find(({ id }) => id === this.qui()) ?? owners.at(0) ?? null;
  });
  private readonly owner = computed<WeekOwner | null>(() => {
    const shown = this.shownOwner();
    return shown && { kind: KINDS[this.by()], id: shown.id };
  });
  protected readonly nextOwner = computed(() => {
    const owners = this.owners();
    const index = owners.findIndex(({ id }) => id === this.shownOwner()?.id);
    return owners.at(index + 1) ?? null;
  });

  protected readonly grid = computed(() => describeGrid(this.store.slots()));
  protected readonly hasSlots = computed(() => this.store.slots().length > 0);

  protected readonly selectedId = linkedSignal<string | null>(
    () => this.seance() ?? null,
  );

  /** The lesson in hand, as it is after each change, or null once it is gone */
  protected readonly lesson = computed(
    () => this.store.book()?.lessons.get(this.selectedId() ?? '') ?? null,
  );
  protected readonly block = computed(() => {
    const lesson = this.lesson();
    return lesson ? this.store.book()!.blockOf(lesson.id) : [];
  });
  private readonly blockIds = computed(() => this.block().map(({ id }) => id));
  protected readonly isLocked = computed(() =>
    this.block().some((lesson) => lesson.isLocked),
  );
  protected readonly isPlaced = computed(
    () => !!this.lesson() && this.lesson()!.weekday !== null,
  );

  /** Changes with the lesson in hand and with every change of the draft */
  private readonly question = computed(() => ({
    id: this.lesson()?.id ?? null,
    isFixed: this.isLocked(),
    isExchanging: this.isExchanging(),
    book: this.store.book(),
  }));
  protected readonly isExchanging = linkedSignal({
    source: this.selectedId,
    computation: () => false,
  });
  protected readonly answer = signal<{
    places: Place[];
    exchanges: Exchange[];
  } | null>(null);
  protected readonly answerProblem = signal('');

  /** A place in conflict, or whose room is taken: the person decides */
  protected readonly doubt = linkedSignal<unknown, Place | null>({
    source: this.question,
    computation: () => null,
  });
  protected readonly freeRooms = signal<{ id: string; name: string }[] | null>(
    null,
  );
  protected readonly roomId = linkedSignal({
    source: () => ({ lesson: this.lesson(), doubt: this.doubt() }),
    computation: ({ lesson, doubt }) =>
      doubt ? '' : (lesson?.roomIds[0] ?? ''),
  });

  protected readonly conflicts = computed(() =>
    this.store.issues().filter(({ level }) => level === 'conflict'),
  );
  protected readonly broken = computed(() =>
    this.store.issues().filter(({ level }) => level === 'required'),
  );
  protected readonly issuesText = computed(() => {
    const [conflicts, broken] = [this.conflicts().length, this.broken().length];
    const text = conflicts ? counted(conflicts, 'conflit') : 'Aucun conflit';
    return broken
      ? `${text}, ${counted(broken, 'règle non respectée', 'règles non respectées')}`
      : text;
  });
  protected readonly areIssuesOpen = signal(false);

  protected readonly courses = computed(() => {
    const [book, owner] = [this.store.book(), this.owner()];
    if (!book || !owner) return [];
    const answer = this.answer();
    return listCourses(book, {
      owner,
      weekdays: this.grid().weekdays,
      selectedIds: this.blockIds(),
      inConflict: lessonsInConflict(this.store.issues()),
      exchanges:
        this.isExchanging() && answer
          ? new Map(answer.exchanges.map((one) => [one.lessonId, one]))
          : null,
    });
  });
  private readonly offered = computed(() => {
    const [book, answer] = [this.store.book(), this.answer()];
    return book && answer ? offerRooms(book, answer.places) : [];
  });
  protected readonly places = computed(() => {
    const book = this.store.book();
    if (!book || this.isExchanging()) return [];
    return listPlaces(
      book,
      this.offered(),
      this.grid().weekdays,
      this.store.slots(),
      this.blockIds(),
    );
  });
  protected readonly ranked = computed(() => {
    const [book, lesson, answer] = [
      this.store.book(),
      this.lesson(),
      this.answer(),
    ];
    if (!book || !lesson || !answer) return null;
    if (this.isExchanging())
      return rankExchanges(book, answer.exchanges, lesson);
    const here = positionOf(lesson).place;
    const isHere = (place: Place) =>
      here?.weekday === place.weekday &&
      here.startMinute === place.startMinute &&
      (here.week ?? null) === place.week;
    return rankPlaces(
      book,
      this.offered().filter((place) => !isHere(place)),
      this.blockIds(),
    );
  });

  protected readonly waiting = computed(() => {
    const [book, owner] = [this.store.book(), this.owner()];
    return book && owner ? listWaiting(book, owner) : [];
  });
  protected readonly waitingCount = computed(
    () =>
      [...(this.store.book()?.lessons.values() ?? [])].filter(
        ({ weekday }) => weekday === null,
      ).length,
  );
  protected readonly ownProblems = computed(() => {
    const ids = this.blockIds();
    return this.describeAll(
      this.store
        .issues()
        .filter(({ lessonIds }) => lessonIds.some((id) => ids.includes(id))),
      ids,
    );
  });
  protected readonly doubtReasons = computed(() => {
    const doubt = this.doubt();
    return doubt ? this.describeAll(doubt.issues, this.blockIds()) : [];
  });

  /** Another room only helps when the room is a part of the problem */
  protected readonly isRoomInDoubt = computed(() =>
    (this.doubt()?.issues ?? []).some(
      ({ code, targetId }) =>
        code === 'room_busy' ||
        (code === 'unavailable' &&
          !!this.lesson()?.roomIds.includes(targetId ?? '')),
    ),
  );

  constructor() {
    this.list.follow(this.annee, this.version);
    this.api
      .call('calculations.solver')
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: ({ isSet }) => this.hasSolver.set(isSet),
        error: () => this.hasSolver.set(false),
      });
    effect(() => {
      const [draft, year] = [this.draft(), this.year()];
      if (draft && year) untracked(() => this.store.open(draft.id, year.id));
    });
    effect((onCleanup) => {
      const { id, isFixed, isExchanging } = this.question();
      const pending = untracked(() => this.ask(id, isFixed, isExchanging));
      onCleanup(() => pending?.unsubscribe());
    });
    effect((onCleanup) => {
      const [lesson, doubt] = [this.lesson(), this.doubt()];
      const pending = untracked(() => this.askRooms(lesson, doubt));
      onCleanup(() => pending?.unsubscribe());
    });
  }

  protected show(change: { par?: string | null; qui?: string | null }) {
    this.navigate(change.par ? { ...change, qui: null } : change);
  }

  protected openVersion(id: string) {
    this.isListOpen.set(false);
    this.drop();
    this.navigate({ version: id });
    this.list.load();
  }

  protected choose({ id }: TimetableCourse) {
    const book = this.store.book();
    if (!id || !book) return;
    if (this.isExchanging() && id !== this.selectedId()) {
      this.exchangeWith(id);
      return;
    }
    this.take(this.selectedId() === id ? null : id);
  }

  protected take(id: string | null) {
    this.selectedId.set(id);
    if (!id) return;
    this.areIssuesOpen.set(false);
    this.panel()?.nativeElement.scrollTo({ top: 0 });
  }

  protected drop() {
    if (this.doubt()) this.doubt.set(null);
    else this.take(null);
  }

  protected placeAt({ id }: TimetablePlace | RankedPlace) {
    const place = this.answer()?.places.find((one) => keyOf(one) === id);
    if (!place) return;
    if (place.state === 'impossible') this.doubt.set(place);
    else this.put(place);
  }

  /** Puts the lesson there, with the room that was chosen if there is one */
  protected put(place: Place) {
    const lesson = this.lesson();
    if (!lesson) return;
    const roomId = this.doubt() ? this.roomId() : '';
    const positions = this.block().map((member): Position => ({
      id: member.id,
      place: {
        weekday: place.weekday,
        startMinute: place.startMinute,
        ...(member.weeks === 'either' && {
          week: place.week ?? member.placedWeek ?? 'a',
        }),
      },
      roomIds: member.id === lesson.id && roomId ? [roomId] : member.roomIds,
    }));
    this.store.move(
      positions,
      `Séance placée ${describePlace(place).replace(/^./, (first) => first.toLowerCase())}.`,
    );
  }

  /** The moves of the solver, sent as any other: they can be undone */
  protected repair(moves: RepairMove[]) {
    this.store.move(
      moves.map(({ id, place, roomIds }) => ({ id, place, roomIds })),
      'Proposition appliquée.',
      () => this.isRepairing.set(false),
    );
  }

  protected putAside() {
    this.store.move(
      this.block().map(({ id, roomIds }) => ({ id, place: null, roomIds })),
      'La séance retourne dans « À placer ».',
    );
  }

  protected changeRoom(id: string) {
    this.roomId.set(id);
    if (this.doubt()) return;
    const lesson = this.lesson()!;
    this.store.move(
      this.block().map((member) => ({
        ...positionOf(member),
        ...(member.id === lesson.id && { roomIds: id ? [id] : [] }),
      })),
      'Salle changée.',
    );
  }

  protected toggleLock() {
    this.store.lock(
      this.block().filter(({ isLocked }) => isLocked === this.isLocked()),
      !this.isLocked(),
    );
  }

  protected exchangeWith(id: string) {
    const lesson = this.lesson();
    const other = this.store.book()?.lessons.get(id);
    const found = this.answer()?.exchanges.find(
      ({ lessonId }) => lessonId === id,
    );
    if (!lesson || !other) return;
    if (!found || found.state === 'impossible') {
      const reasons = found
        ? this.describeAll(found.issues, [lesson.id, id])
        : [];
      this.toaster.show(
        reasons.join(' ') || 'Ces deux séances ne peuvent pas être échangées.',
        { tone: 'warning' },
      );
      return;
    }
    const [mine, theirs] = [positionOf(lesson), positionOf(other)];
    const swap = (from: Position, to: Position): Position => ({
      ...from,
      place: {
        weekday: to.place!.weekday,
        startMinute: to.place!.startMinute,
        ...(from.place!.week && { week: from.place!.week }),
      },
    });
    this.store.move(
      [swap(mine, theirs), swap(theirs, mine)],
      'Séances échangées.',
      () => this.isExchanging.set(false),
    );
  }

  /** Opens the week of a class where the problem can be seen */
  protected openIssue({ lessonIds }: Issue) {
    const book = this.store.book();
    const lesson = book?.lessons.get(lessonIds[0]);
    if (!book || !lesson) return;
    const owner = this.owner();
    if (!owner || !book.belongsTo(lesson, owner)) {
      const qui = book.classIdsOf(lesson).at(0);
      if (qui) this.navigate({ par: 'classe', qui });
    }
    this.take(lesson.id);
  }

  protected describeIssue(issue: Issue) {
    const book = this.store.book()!;
    const [own] = issue.lessonIds;
    const lesson = book.lessons.get(own);
    const place =
      lesson?.weekday && lesson.startMinute !== null
        ? writePlace({
            weekday: lesson.weekday,
            startMinute: lesson.startMinute,
          })
        : '';
    return {
      reason: book.describe(issue, own ? [own] : []),
      detail: [lesson && book.nameOf(lesson), place.toLowerCase()]
        .filter(Boolean)
        .join(', '),
    };
  }

  protected subjectOf(lesson: Lesson) {
    return this.store.book()!.courseOf(lesson).subject.name;
  }

  protected whereIs(lesson: Lesson) {
    if (lesson.weekday === null || lesson.startMinute === null)
      return 'Pas encore placée';
    return writePlace({
      weekday: lesson.weekday,
      startMinute: lesson.startMinute,
    });
  }

  private describeAll(issues: Issue[], ids: string[]) {
    return this.store.book()?.reasonsOf(issues, ids) ?? [];
  }

  private ask(id: string | null, isFixed: boolean, isExchanging: boolean) {
    this.answer.set(null);
    this.answerProblem.set('');
    if (!id || isFixed) return undefined;
    const params = { id };
    return forkJoin({
      places: isExchanging
        ? of([])
        : this.api.call('lesson_places.places', { params }),
      exchanges: isExchanging
        ? this.api.call('lesson_places.exchanges', { params })
        : of([]),
    }).subscribe({
      next: (answer) => this.answer.set(answer),
      error: (failure: ApiFailure) =>
        this.answerProblem.set(describeFailure(failure)),
    });
  }

  private askRooms(lesson: Lesson | null, doubt: Place | null) {
    this.freeRooms.set(null);
    const place = doubt ?? (lesson && positionOf(lesson).place);
    if (!lesson || !place) return undefined;
    const { weekday, startMinute, week } = place;
    const query = { weekday, startMinute, ...(week && { week }) };
    return this.api
      .call('lesson_places.rooms', { params: { id: lesson.id }, query })
      .subscribe({
        next: ({ roomIds }) => this.freeRooms.set(this.nameRooms(roomIds)),
        error: (failure: ApiFailure) =>
          this.answerProblem.set(describeFailure(failure)),
      });
  }

  private nameRooms(ids: string[]) {
    const own = this.doubt() ? [] : (this.lesson()?.roomIds ?? []);
    return [...new Set([...own, ...ids])].map((id) => ({
      id,
      name: this.store.book()!.roomName(id),
    }));
  }

  private navigate(queryParams: Record<string, string | null>) {
    void this.router.navigate([], {
      queryParams,
      queryParamsHandling: 'merge',
    });
  }

  protected goToOwner({ id }: { id: string }) {
    this.take(null);
    this.navigate({ qui: id });
  }
}
