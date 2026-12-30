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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeCheckbox,
  AeEmptyState,
  AeIcon,
  AeIconButton,
  AeInlineQuestion,
  AeInput,
  AeLine,
  AeLines,
  AeSearchField,
  AeSkeletonRows,
  AeStrip,
  AeTooltip,
  IconName,
} from '@gadia/aether-ui';
import { AeHoursLeft } from '@gadia/aether-ui/timetable';

import { ApiClient, Response } from '@core/api-client';
import { PageLayout } from '@shared/page-layout';
import { nameOf } from '@shared/person-name';
import { counted, formatHours, listed, plain } from '@shared/texts';
import { YearSelect } from '@shared/year-select';

import { ApplyDrawer } from './apply-drawer';
import { DraftList } from './draft-list';
import { DraftStore } from './draft-store';
import { Lesson, LessonLink } from './draft-texts';
import {
  copyLessons,
  CourseState,
  LINKS,
  NewLesson,
  sharedMinutes,
  stateOfCourse,
  usualSplits,
  WEEKS,
} from './lesson-plan';
import { LinkDrawer } from './link-drawer';

const STATES: Record<CourseState, { icon: IconName; text: string }> = {
  teacher: { icon: 'user-minus', text: 'Sans professeur' },
  duration: { icon: 'question', text: 'Durée à donner' },
  left: { icon: 'warning', text: 'Heures à répartir' },
  over: { icon: 'warning-circle', text: 'Trop d’heures' },
  ready: { icon: 'check-circle', text: 'Tout est réparti' },
};

/** What the list of the room types gives for a lesson that takes none */
const NO_ROOM = 'none';

/** Long enough for an afternoon of practical work */
const LONGEST = 4;

/**
 * Shares the hours of each course into lessons, before they are placed on the grid.
 */
@Component({
  selector: 'gadia-lessons',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeCheckbox,
    AeEmptyState,
    AeHoursLeft,
    AeIcon,
    AeIconButton,
    AeInlineQuestion,
    AeInput,
    AeLine,
    AeLines,
    AeSearchField,
    AeSkeletonRows,
    AeStrip,
    AeTooltip,
    ApplyDrawer,
    LinkDrawer,
    PageLayout,
    RouterLink,
    YearSelect,
  ],
  providers: [DraftList, DraftStore],
  templateUrl: './lessons.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Lessons {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  protected readonly list = inject(DraftList);
  protected readonly store = inject(DraftStore);
  protected readonly nameOf = nameOf;
  protected readonly formatHours = formatHours;
  protected readonly states = STATES;
  protected readonly links = LINKS;
  protected readonly weeks = Object.entries(WEEKS);
  protected readonly noRoom = NO_ROOM;

  readonly annee = input<string>();
  readonly version = input<string>();
  readonly enseignement = input<string>();

  protected readonly search = signal('');
  protected readonly onlyTodo = signal(false);
  protected readonly roomTypes = signal<Response<'room_types.index'>>([]);

  /** Counted minutes of one hour of lesson, and of the parts that it is cut in */
  private readonly hourMinutes = computed(
    () => this.store.slots().at(0)?.countedMinutes ?? 60,
  );
  private readonly minutesOf = (slotCount: number) =>
    Math.round((slotCount * this.hourMinutes()) / this.store.stepsPerHour());
  protected readonly lengths = computed(() =>
    Array.from({ length: LONGEST * this.store.stepsPerHour() }, (_, index) => ({
      slotCount: index + 1,
      text: formatHours(this.minutesOf(index + 1)),
    })),
  );

  private readonly lessonsOf = computed(() => {
    const found = new Map<string, Lesson[]>();
    for (const lesson of this.store.book()?.lessons.values() ?? [])
      found.set(lesson.courseId, [
        ...(found.get(lesson.courseId) ?? []),
        lesson,
      ]);
    return found;
  });
  protected readonly courses = computed(() =>
    (this.store.book()?.board.courses ?? [])
      .map((course) => ({
        course,
        groups: listed(course.groups.map(({ name }) => name)),
        state: stateOfCourse(course, this.lessonsOf().get(course.id) ?? []),
      }))
      .sort(
        (first, second) =>
          first.course.subject.name.localeCompare(
            second.course.subject.name,
            'fr',
          ) || first.groups.localeCompare(second.groups, 'fr'),
      ),
  );
  protected readonly todoCount = computed(
    () => this.courses().filter(({ state }) => state !== 'ready').length,
  );
  protected readonly summary = computed(() =>
    this.todoCount()
      ? `${counted(this.todoCount(), 'enseignement')} à compléter`
      : 'Tous les enseignements sont prêts',
  );
  protected readonly found = computed(() => {
    const words = plain(this.search()).split(/\s+/).filter(Boolean);
    return this.courses().filter(({ course, groups, state }) => {
      const text = plain(
        [
          course.subject.name,
          groups,
          ...course.teachers.map(({ teacher }) => nameOf(teacher)),
        ].join(' '),
      );
      return (
        words.every((word) => text.includes(word)) &&
        (!this.onlyTodo() || state !== 'ready')
      );
    });
  });
  protected readonly opened = computed(() => {
    const courses = this.courses();
    return (
      courses.find(({ course }) => course.id === this.enseignement()) ??
      courses.at(0) ??
      null
    );
  });
  protected readonly course = computed(() => this.opened()?.course ?? null);
  private readonly courseId = computed(() => this.course()?.id);
  protected readonly lessons = computed(
    () => this.lessonsOf().get(this.courseId() ?? '') ?? [],
  );
  protected readonly sharedHours = computed(
    () => sharedMinutes(this.lessons()) / 60,
  );
  protected readonly splits = computed(() =>
    usualSplits(
      this.course()?.weeklyMinutes ?? null,
      this.hourMinutes(),
      this.store.stepsPerHour(),
    ),
  );
  protected readonly teachersText = computed(() =>
    listed([
      ...new Set(
        (this.course()?.teachers ?? []).map(({ teacher }) => nameOf(teacher)),
      ),
    ]),
  );
  protected readonly team = computed(() => {
    const teachers = this.course()?.teachers ?? [];
    return [
      ...new Map(teachers.map(({ teacher }) => [teacher.id, teacher])).values(),
    ];
  });

  /** What each teacher gives, when each lesson has one of them */
  protected readonly shares = computed(() => {
    const course = this.course();
    if (!course?.sharesHours) return [];
    return this.team().map((teacher) => {
      const own = this.lessons().filter(({ teacherIds }) =>
        teacherIds?.includes(teacher.id),
      );
      const wanted = course.teachers.find(
        (one) => one.teacher.id === teacher.id,
      )?.weeklyMinutes;
      return {
        name: nameOf(teacher),
        given: formatHours(sharedMinutes(own)),
        wanted: wanted ? formatHours(wanted) : '',
      };
    });
  });

  /** Only a course with several groups or teachers has something to choose in a lesson */
  protected readonly canDetail = computed(
    () => this.team().length > 1 || (this.course()?.groups.length ?? 0) > 1,
  );
  protected readonly detailId = linkedSignal<unknown, string>({
    source: this.courseId,
    computation: () => '',
  });

  /** A way to share that would erase the lessons that exist */
  protected readonly replacement = linkedSignal<unknown, NewLesson[] | null>({
    source: this.courseId,
    computation: () => null,
  });
  protected readonly courseLinks = computed(() => {
    const ids = new Set(this.lessons().map(({ id }) => id));
    return (this.store.book()?.board.links ?? []).filter(({ lessonIds }) =>
      lessonIds.some((id) => ids.has(id)),
    );
  });
  protected readonly isLinking = signal(false);
  protected readonly isApplying = signal(false);

  constructor() {
    this.list.follow(this.annee, this.version);
    this.api
      .call('room_types.index')
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (types) => this.roomTypes.set(types),
        error: () => {},
      });
    effect(() => {
      const [draft, year] = [this.list.draft(), this.list.year()];
      if (draft && year) untracked(() => this.store.open(draft.id, year.id));
    });
  }

  protected open(id: string) {
    void this.router.navigate([], {
      queryParams: { enseignement: id },
      queryParamsHandling: 'merge',
    });
  }

  protected split(lessons: NewLesson[]) {
    if (this.lessons().length) this.replacement.set(lessons);
    else this.create(lessons, false);
  }

  protected replace() {
    this.create(this.replacement()!, true);
  }

  protected add() {
    this.create(
      [
        {
          count: 1,
          slotCount: this.store.stepsPerHour(),
          countedMinutes: this.hourMinutes(),
          weeks: 'all',
        },
      ],
      false,
    );
  }

  protected changeLength(lesson: Lesson, text: string) {
    const slotCount = Number(text);
    this.update(lesson, {
      slotCount,
      countedMinutes: this.minutesOf(slotCount),
    });
  }

  protected changeWeeks(lesson: Lesson, weeks: string) {
    this.update(lesson, { weeks: weeks as Lesson['weeks'] });
  }

  protected changeRoomType(lesson: Lesson, id: string) {
    this.update(
      lesson,
      id === NO_ROOM
        ? { needsRoom: false }
        : { needsRoom: true, roomTypeId: id || null },
    );
  }

  /** A lesson of one hour never crosses anything */
  protected canCross = ({ slotCount }: Lesson) =>
    slotCount > this.store.stepsPerHour();

  /** All the groups or teachers of the course is the same as none in particular */
  protected toggle(
    lesson: Lesson,
    key: 'groupIds' | 'teacherIds',
    id: string,
    isIn: boolean,
  ) {
    const all =
      key === 'groupIds'
        ? this.course()!.groups.map((group) => group.id)
        : this.team().map((teacher) => teacher.id);
    const ids = all.filter((one) =>
      one === id ? isIn : (lesson[key] ?? all).includes(one),
    );
    if (key === 'groupIds' && !ids.length) return;
    this.update(lesson, { [key]: ids.length === all.length ? null : ids });
  }

  protected isIn = (ids: string[] | null, id: string) =>
    ids?.includes(id) ?? true;

  protected remove({ id }: Lesson) {
    this.store.change(
      this.api.call('lessons.remove', {
        params: { id: this.list.draftId()! },
        body: { ids: [id] },
      }),
      'Séance retirée.',
    );
  }

  protected unlink({ id }: LessonLink) {
    this.store.change(
      this.api.call('lesson_places.unlink', { params: { id } }),
      'Lien retiré.',
    );
  }

  protected link(body: {
    kind: LessonLink['kind'];
    isRequired: boolean;
    lessonIds: string[];
  }) {
    this.store.change(
      this.api.call('lesson_places.link', {
        params: { id: this.list.draftId()! },
        body,
      }),
      'Lien ajouté.',
      () => this.isLinking.set(false),
    );
  }

  protected apply(courseIds: string[]) {
    this.store.change(
      this.api.call('lessons.create', {
        params: { id: this.list.draftId()! },
        body: {
          courseIds,
          lessons: copyLessons(this.lessons()),
          isReplacing: true,
        },
      }),
      `${counted(courseIds.length, 'enseignement')} ${courseIds.length > 1 ? 'ont' : 'a'} changé.`,
      () => this.isApplying.set(false),
    );
  }

  protected describeLink({ lessonIds }: LessonLink) {
    const book = this.store.book()!;
    return listed(lessonIds.map((id) => this.nameLesson(id, book.lessons)));
  }

  private nameLesson(id: string, lessons: Map<string, Lesson>) {
    const lesson = lessons.get(id);
    if (!lesson) return 'une séance';
    const others = this.lessonsOf().get(lesson.courseId) ?? [];
    const number = others.findIndex((one) => one.id === id) + 1;
    return `${this.store.book()!.nameOf(lesson)}, séance ${number}`;
  }

  private create(lessons: NewLesson[], isReplacing: boolean) {
    this.store.change(
      this.api.call('lessons.create', {
        params: { id: this.list.draftId()! },
        body: { courseIds: [this.courseId()!], lessons, isReplacing },
      }),
      'Séances enregistrées.',
      () => this.replacement.set(null),
    );
  }

  protected update(
    { id, version }: Lesson,
    change: Partial<
      Pick<
        Lesson,
        | 'slotCount'
        | 'countedMinutes'
        | 'weeks'
        | 'roomTypeId'
        | 'needsRoom'
        | 'canCrossRecess'
        | 'isRoomPending'
        | 'groupIds'
        | 'teacherIds'
      >
    >,
  ) {
    this.store.change(
      this.api.call('lessons.update', {
        params: { id },
        body: { version, ...change },
      }),
      ({ isUnplaced }) =>
        isUnplaced
          ? 'Séance modifiée. Elle retourne dans « À placer ».'
          : 'Séance modifiée.',
    );
  }
}
