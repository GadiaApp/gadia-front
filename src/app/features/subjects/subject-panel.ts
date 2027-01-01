import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeCheckbox,
  AeField,
  AeFooter,
  AeInlineQuestion,
  AeInput,
  AeModal,
  AeSubjectColorPicker,
  AeSubjectPreview,
  injectFocus,
} from '@gadia/aether-ui';
import {
  concat,
  defer,
  forkJoin,
  last,
  map,
  Observable,
  of,
  switchMap,
  tap,
} from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { SchoolYear, yearName } from '@core/school-years';
import { injectChange } from '@shared/change';
import { Course } from '@shared/course-texts';
import {
  durationsOf,
  Level,
  LevelOf,
  mapLevels,
} from '@shared/level-durations';
import { ChosenTeacher, TeacherChoice } from '@shared/teacher-choice';
import { counted, listed } from '@shared/texts';

import { changedLevels, DurationChoice, NewDurations } from './duration-choice';
import { findTwin, freeColour, Subject, SubjectTeacher } from './subject-list';

/** What the page does once a subject is saved. Without an id, it no longer exists. */
export interface SavedSubject {
  id: string | null;
  text: string;
}

const idsOf = (people: { id: string }[]) =>
  people
    .map(({ id }) => id)
    .sort()
    .join();

/**
 * Creates a subject of the school or corrects it, with those who can teach it and how long it
 * lasts in each level. Also takes it out of service or deletes it.
 */
@Component({
  selector: 'gadia-subject-panel',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeCheckbox,
    AeField,
    AeFooter,
    AeInlineQuestion,
    AeInput,
    AeModal,
    AeSubjectColorPicker,
    AeSubjectPreview,
    DurationChoice,
    TeacherChoice,
  ],
  templateUrl: './subject-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubjectPanel {
  private readonly api = inject(ApiClient);
  private readonly abilities = inject(Abilities);
  private readonly focus = injectFocus();
  protected readonly change = injectChange();
  protected readonly counted = counted;

  /** Null for a new subject */
  readonly subject = input<Subject | null>(null);
  readonly subjects = input.required<Subject[]>();

  /** Those of the year, for all the subjects */
  readonly courses = input<Course[]>([]);

  /** Those of all the subjects */
  readonly teachers = input<SubjectTeacher[]>([]);
  readonly year = input<SchoolYear | null>(null);

  /** Whether the school has levels where the pupils choose some */
  readonly hasSpecialities = input(false);

  readonly saved = output<SavedSubject>();

  /** Asks for the subject that already has the name */
  readonly opened = output<Subject>();
  readonly closed = output<void>();

  protected readonly canDescribe = computed(() =>
    this.abilities.can('structure.manage'),
  );
  protected readonly canTeach = computed(() =>
    this.abilities.can('class.manage'),
  );

  protected readonly name = linkedSignal(() => this.subject()?.name ?? '');
  protected readonly shortName = linkedSignal(
    () => this.subject()?.shortName ?? '',
  );
  protected readonly code = linkedSignal(() => this.subject()?.code ?? '');
  protected readonly isGeneric = linkedSignal(
    () => this.subject()?.isGeneric ?? false,
  );
  protected readonly isElective = linkedSignal(
    () => this.subject()?.isElective ?? false,
  );

  /** What it is a part of. A subject can be a part of itself, next to others: that is not shown */
  private readonly knownWholeId = computed(() => {
    const subject = this.subject();
    return subject && subject.wholeId !== subject.id ? subject.wholeId : null;
  });
  protected readonly wholeId = linkedSignal(() => this.knownWholeId());
  protected readonly wholes = computed(() => {
    const own = this.subject()?.id;
    const hasParts = this.others().some(({ wholeId }) => wholeId === own);
    if (own && hasParts) return [];
    return this.others().filter(
      ({ id, isActive, isGeneric, wholeId }) =>
        isActive && !isGeneric && (!wholeId || wholeId === id),
    );
  });
  protected readonly colour = linkedSignal(
    () => this.subject()?.colour ?? freeColour(this.subjects()),
  );
  private readonly knownTeachers = computed(() => {
    const id = this.subject()?.id;
    return this.teachers().filter(
      ({ subjectIds }) => !!id && subjectIds.includes(id),
    );
  });
  protected readonly chosenTeachers = linkedSignal<ChosenTeacher[]>(() =>
    this.knownTeachers(),
  );
  protected readonly newDurations = linkedSignal<Subject | null, NewDurations>({
    source: this.subject,
    computation: () => new Map(),
  });
  protected readonly question = linkedSignal<
    Subject | null,
    'close' | 'delete' | null
  >({ source: this.subject, computation: () => null });

  /** Kept when the creation worked and what follows did not: the next try goes on from there */
  private createdId: string | null = null;

  protected readonly others = computed(() =>
    this.subjects().filter(({ id }) => id !== this.subject()?.id),
  );
  protected readonly twin = computed(() =>
    findTwin(this.others(), this.name()),
  );
  protected readonly sharing = computed(() => {
    const names = this.others()
      .filter(({ colour }) => colour === this.colour())
      .map(({ name }) => name);
    return names.length
      ? `Aussi utilisée par ${listed(names)}.`
      : 'Aucune autre matière ne l’utilise.';
  });
  protected readonly missing = computed(() => {
    if (!this.canDescribe()) return '';
    if (!this.name().trim()) return 'Donnez un nom à la matière.';
    return this.twin() ? 'Ce nom est déjà pris.' : '';
  });

  protected readonly own = computed(() =>
    this.courses().filter(({ subject }) => subject.id === this.subject()?.id),
  );
  protected readonly subtitle = computed(() => {
    if (!this.subject()) return 'Une seule fois pour tout l’établissement';
    const year = this.year();
    return this.canTeach() && year
      ? `${counted(this.own().length, 'enseignement')} en ${yearName(year)}`
      : '';
  });
  protected readonly consequence = computed(() => {
    const total = this.own().length;
    const current = !total
      ? ''
      : total > 1
        ? `Ses ${total} enseignements actuels continuent. `
        : 'Son enseignement actuel continue. ';
    return `Elle ne sera plus proposée pour un nouvel enseignement. ${current}Elle reste visible dans les années passées.`;
  });

  /** Null until the first answer */
  private readonly structure = signal<{
    levels: Level[];
    levelOf: LevelOf;
  } | null>(null);
  protected readonly durations = computed(() => {
    const structure = this.structure();
    return structure
      ? durationsOf(this.own(), structure.levels, structure.levelOf)
      : [];
  });
  private readonly changed = computed(() =>
    changedLevels(this.durations(), this.newDurations()),
  );
  protected readonly saveLabel = computed(() => {
    if (!this.subject()) return 'Créer la matière';
    const total = this.changed().reduce((sum, { count }) => sum + count, 0);
    return total
      ? `Enregistrer et changer ${counted(total, 'enseignement')}`
      : 'Enregistrer';
  });

  constructor() {
    effect((onCleanup) => {
      const year = this.year();
      if (!this.own().length || !this.canTeach()) return;
      if (!year || year.state === 'over') return;
      const reading = untracked(() => this.readLevels(year.id));
      onCleanup(() => reading.unsubscribe());
    });
  }

  private readLevels(id: string) {
    return forkJoin({
      levels: this.api.call('levels.index'),
      overview: this.api.call('groups.overview', { params: { id } }),
    }).subscribe({
      next: ({ levels, overview }) =>
        this.structure.set({ levels, levelOf: mapLevels(overview) }),
      error: (failure: ApiFailure) =>
        this.change.problem.set(describeFailure(failure)),
    });
  }

  protected ask(question: 'close' | 'delete') {
    this.change.problem.set('');
    this.question.set(question);
    this.focus('ae-inline-question');
  }

  protected save() {
    if (this.missing() || this.question()) return;
    const subject = this.subject();
    const name = this.name().trim() || (subject?.name ?? '');
    const described = subject
      ? this.describe(subject).pipe(map(() => subject.id))
      : defer(() => this.create(name));
    const text = `${name} est ${subject ? 'enregistrée' : 'créée'}.`;
    this.change.send(
      described.pipe(switchMap((id) => this.complete(id).pipe(map(() => id)))),
      (id) => this.saved.emit({ id, text }),
    );
  }

  private create(name: string): Observable<string> {
    const [shortName, code] = [this.shortName().trim(), this.code().trim()];
    const body = {
      name,
      colour: this.colour(),
      ...(shortName && { shortName }),
      ...(code && { code }),
      ...(this.isGeneric() && { isGeneric: true }),
      ...(this.isElective() && { isElective: true }),
    };
    const createdId = this.createdId;
    if (createdId)
      return this.api
        .call('subjects.update', { params: { id: createdId }, body })
        .pipe(map(() => createdId));
    return this.api.call('subjects.create', { body }).pipe(
      map(({ id }) => id),
      tap((created) => (this.createdId = created)),
    );
  }

  /** Only what is different: a colleague can be changing the rest */
  private describe(subject: Subject): Observable<null> {
    const [name, shortName, code, colour] = [
      this.name().trim(),
      this.shortName().trim(),
      this.code().trim(),
      this.colour(),
    ];
    const body = {
      ...(name !== subject.name && { name }),
      ...(shortName && shortName !== subject.shortName && { shortName }),
      ...(code !== (subject.code ?? '') && { code: code || null }),
      ...(colour !== subject.colour && { colour }),
      ...(this.isGeneric() !== subject.isGeneric && {
        isGeneric: this.isGeneric(),
      }),
      ...(this.isElective() !== subject.isElective && {
        isElective: this.isElective(),
      }),
    };
    if (!this.canDescribe() || !Object.keys(body).length) return of(null);
    return this.api.call('subjects.update', {
      params: { id: subject.id },
      body,
    });
  }

  /**
   * Leaves a subject for another one. The first part of a subject that is taught under its own
   * name joins it: the groups need a course for both.
   */
  private moveInto(id: string): Observable<unknown>[] {
    const [former, next] = [this.knownWholeId(), this.wholeId()];
    if (former === next || !this.canDescribe()) return [];
    const partsOf = (whole: string) =>
      this.subjects()
        .filter((one) => one.wholeId === whole && one.id !== id)
        .map((one) => one.id);
    const write = (whole: string, partIds: string[]) =>
      this.api.call('subjects.set_parts', {
        params: { id: whole },
        body: { partIds },
      });
    const calls: Observable<unknown>[] = [];
    if (former) {
      const left = partsOf(former);
      calls.push(write(former, left.join() === former ? [] : left));
    }
    if (next) {
      const known = partsOf(next);
      const isTaught = this.courses().some(
        ({ subject }) => subject.id === next,
      );
      const first = !known.length && isTaught ? [next] : known;
      calls.push(write(next, [...first, id]));
    }
    return calls;
  }

  /** What it is a part of, the teachers, then the hours */
  private complete(id: string) {
    const calls = this.moveInto(id);
    const teachers = this.chosenTeachers();
    if (idsOf(teachers) !== idsOf(this.knownTeachers()))
      calls.push(
        this.api.call('subject_teachers.update', {
          params: { id },
          body: { teacherIds: teachers.map((person) => person.id) },
        }),
      );
    const [year, changed] = [this.year(), this.changed()];
    if (year && changed.length) {
      const hours = changed.map(({ level, next }) => ({
        subjectId: id,
        levelId: level.id,
        weeklyMinutes: next,
      }));
      calls.push(
        this.api.call('courses.set_hours', {
          params: { id: year.id },
          body: { hours },
        }),
      );
    }
    return concat(...calls).pipe(last(null, null));
  }

  protected setActive({ id, name }: Subject, isActive: boolean) {
    this.change.send(
      this.api.call('subjects.update', { params: { id }, body: { isActive } }),
      () =>
        this.saved.emit({
          id,
          text: isActive
            ? `${name} est de nouveau en service.`
            : `${name} est hors service.`,
        }),
    );
  }

  protected remove({ id, name }: Subject) {
    this.change.send(
      this.api.call('subjects.remove', { params: { id } }),
      () => this.saved.emit({ id: null, text: `${name} est supprimée.` }),
      (failure: ApiFailure) => {
        this.question.set(null);
        return failure.code === 'E_IN_USE'
          ? 'Cette matière est utilisée : elle ne peut pas être supprimée. Mettez-la plutôt hors service.'
          : describeFailure(failure);
      },
    );
  }
}
