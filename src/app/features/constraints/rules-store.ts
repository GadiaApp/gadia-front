import { computed, inject, Injectable, signal } from '@angular/core';
import { forkJoin, map, Observable, switchMap, tap } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { nameOf } from '@shared/person-name';

import { gridOf, HoursRule, Rules } from './hours-plan';
import { Audience, Gap, LimitRow, SubjectLimit } from './rule-texts';

export type TargetKind = 'teacher' | 'group' | 'room';

export interface Target {
  kind: TargetKind;
  id: string;
}

/** Somebody or something that can have constraints */
export interface Named extends Target {
  name: string;
  hint: string;
  isClass: boolean;

  /** False for a teacher who has no course left this year: their constraints can only leave */
  canHave: boolean;
}

interface Edit {
  target: Target;
  hours: HoursRule[];
}

interface Job<Result = unknown> {
  /** Told the year and the version to change */
  call: (
    params: { id: string },
    version: number,
  ) => Observable<Result & { version: number }>;
  done: (result: Result) => void;
  fail: (text: string) => void;
}

/** Several hours are often painted in a row: they leave together */
const PAINTING_MS = 700;

const COLUMNS = {
  teacher: 'teacherId',
  group: 'groupId',
  room: 'roomId',
} as const;

const keyOf = ({ kind, id }: Target) => `${kind} ${id}`;

const describe = (failure: ApiFailure) => {
  switch (failure.code) {
    case 'E_CHANGED_MEANWHILE':
      return 'Un collègue vient de changer des contraintes. La page est à jour : refaites votre changement.';
    case 'E_INVALID_RULE':
      return 'Cette règle existe déjà, ou ses valeurs se contredisent.';
    case 'E_TEACHER_REFUSED':
      return 'Une de ces personnes n’a plus de cours cette année.';
    default:
      return describeFailure(failure);
  }
};

/**
 * The constraints of a year and their names. Changes leave one after the other, each with the
 * version that the former one left, and the constraints are read again after each of them.
 */
@Injectable()
export class RulesStore {
  private readonly api = inject(ApiClient);
  private readonly loaded = signal<{
    rules: Rules;
    rooms: Response<'rooms.index'>;
    sites: Response<'sites.index'>;
    subjects: Response<'subjects.index'>;
    slots: Response<'school_hours.slots'>['slots'];
    weeks: Response<'school_hours.weeks'>['weeks'];
  } | null>(null);
  private readonly edits = signal<ReadonlyMap<string, Edit>>(new Map());
  private readonly queue: (Job<any> & { yearId: string })[] = [];
  private readonly versions = new Map<string, number>();
  private readonly sent = new Set<Edit>();
  private yearId = '';
  private timer?: ReturnType<typeof setTimeout>;

  readonly problem = signal('');
  readonly saving = signal(false);

  readonly rules = computed(() => this.loaded()?.rules ?? null);
  readonly sites = computed(() => this.loaded()?.sites ?? []);
  readonly subjects = computed(() => this.loaded()?.subjects ?? []);
  readonly grid = computed(() => gridOf(this.loaded()?.slots ?? []));
  readonly usesWeeks = computed(() =>
    (this.loaded()?.weeks ?? []).some(({ kind }) => kind !== null),
  );

  /** What was painted and is not in the school's data yet */
  readonly isWaiting = computed(() => this.edits().size > 0);

  readonly targets = computed<Named[]>(() => {
    const loaded = this.loaded();
    if (!loaded) return [];
    const { rules, rooms, sites } = loaded;
    const siteName = (id: string) =>
      sites.length > 1 ? (sites.find((one) => one.id === id)?.name ?? '') : '';
    return [
      ...rules.teachers.map((one) => ({
        kind: 'teacher' as const,
        id: one.id,
        name: nameOf(one),
        hint: one.hasCourse
          ? one.subjects.join(', ')
          : 'N’a plus de cours cette année',
        isClass: false,
        canHave: one.hasCourse,
      })),
      ...rules.groups.map(({ id, kind, name }) => ({
        kind: 'group' as const,
        id,
        name,
        hint: kind === 'class' ? '' : 'Groupe',
        isClass: kind === 'class',
        canHave: true,
      })),
      ...rooms
        .filter(({ isActive }) => isActive)
        .map(({ id, name, siteId }) => ({
          kind: 'room' as const,
          id,
          name,
          hint: siteName(siteId),
          isClass: false,
          canHave: true,
        })),
    ];
  });

  open(yearId: string) {
    this.flush();
    this.yearId = yearId;
    this.loaded.set(null);
    this.load();
  }

  load() {
    const id = this.yearId;
    const params = { id };
    this.problem.set('');
    forkJoin({
      rules: this.api.call('timetable_rules.show', { params }),
      rooms: this.api.call('rooms.index'),
      sites: this.api.call('sites.index'),
      subjects: this.api.call('subjects.index'),
      slots: this.api
        .call('school_hours.slots', { params })
        .pipe(map(({ slots }) => slots)),
      weeks: this.api
        .call('school_hours.weeks', { params })
        .pipe(map(({ weeks }) => weeks)),
    }).subscribe({
      next: (loaded) => {
        if (id !== this.yearId) return;
        this.versions.set(id, loaded.rules.version);
        this.loaded.set(loaded);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  nameOf(target: Target) {
    const key = keyOf(target);
    return this.targets().find((one) => keyOf(one) === key)?.name;
  }

  hoursOf(target: Target): HoursRule[] {
    const edit = this.edits().get(keyOf(target));
    if (edit) return edit.hours;
    const column = COLUMNS[target.kind];
    return (this.rules()?.unavailabilities ?? [])
      .filter((one) => one[column] === target.id)
      .map(({ weekday, startMinute, endMinute, weeks, isRequired }) => ({
        weekday,
        startMinute,
        endMinute,
        weeks,
        isRequired,
      }));
  }

  /** Shown at once, sent a little later */
  editHours(target: Target, hours: HoursRule[]) {
    this.problem.set('');
    this.edits.update((edits) =>
      new Map(edits).set(keyOf(target), { target, hours }),
    );
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), PAINTING_MS);
  }

  /** Sends now what is waiting, before the page shows something else */
  flush() {
    clearTimeout(this.timer);
    for (const [key, edit] of this.edits()) {
      if (this.sent.has(edit)) continue;
      this.sent.add(edit);
      const { target, hours } = edit;
      this.sendHours(target.kind, [target.id], hours, {
        done: () => this.forget(key, edit),
        fail: (text) => {
          this.forget(key, edit);
          this.problem.set(text);
        },
      });
    }
  }

  sendHours(
    kind: TargetKind,
    targetIds: string[],
    hours: HoursRule[],
    then: Pick<Job, 'done' | 'fail'>,
  ) {
    this.send({
      ...then,
      call: (params, version) =>
        this.api.call('timetable_rules.update_hours', {
          params,
          body: { version, kind, targetIds, hours },
        }),
    });
  }

  /** Without any target, these are the values of the school */
  sendLimits(
    audience: Audience,
    targetIds: string[],
    limits: Pick<LimitRow, 'kind' | 'value' | 'isRequired'>[],
    then: Pick<Job, 'done' | 'fail'>,
  ) {
    this.send({
      ...then,
      call: (params, version) =>
        this.api.call('timetable_rules.update_limits', {
          params,
          body: { version, audience, targetIds, limits },
        }),
    });
  }

  sendRecess(
    rule: { protectsRecess: boolean; exemptsLongLessons: boolean },
    then: Pick<Job, 'done' | 'fail'>,
  ) {
    this.send({
      ...then,
      call: (params, version) =>
        this.api.call('timetable_rules.update_recess', {
          params,
          body: { version, ...rule },
        }),
    });
  }

  sendSubjects(
    { limits, gaps }: { limits: SubjectLimit[]; gaps: Gap[] },
    then: Pick<Job, 'done' | 'fail'>,
  ) {
    this.send({
      ...then,
      call: (params, version) =>
        this.api.call('timetable_rules.update_subjects', {
          params,
          body: { version, limits, gaps },
        }),
    });
  }

  sendPlaces(
    { lunch, travels }: Pick<Rules, 'lunch' | 'travels'>,
    then: Pick<Job, 'done' | 'fail'>,
  ) {
    this.send({
      ...then,
      call: (params, version) =>
        this.api.call('timetable_rules.update_places', {
          params,
          body: { version, lunch, travels },
        }),
    });
  }

  copyFrom(
    fromId: string,
    then: Pick<Job<Response<'timetable_rules.copy'>>, 'done' | 'fail'>,
  ) {
    this.send({
      ...then,
      call: (params, version) =>
        this.api.call('timetable_rules.copy', {
          params,
          body: { version, fromId },
        }),
    });
  }

  private send<Result>(job: Job<Result>) {
    this.queue.push({ ...job, yearId: this.yearId });
    this.next();
  }

  private next() {
    if (this.saving()) return;
    const job = this.queue.shift();
    if (!job) return;
    const id = job.yearId;
    this.saving.set(true);
    job
      .call({ id }, this.versions.get(id)!)
      .pipe(
        tap(({ version }) => this.versions.set(id, version)),
        switchMap((result) => this.readRules(id).pipe(map(() => result))),
      )
      .subscribe({
        next: (result) => {
          this.saving.set(false);
          job.done(result);
          this.next();
        },
        error: (failure: ApiFailure) => {
          this.saving.set(false);
          const text = describe(failure);
          for (const lost of [job, ...this.queue.splice(0)]) lost.fail(text);
          this.readRules(id).subscribe({ error: () => undefined });
        },
      });
  }

  private readRules(id: string) {
    return this.api.call('timetable_rules.show', { params: { id } }).pipe(
      map((rules) => {
        const loaded = this.loaded();
        this.versions.set(id, rules.version);
        if (loaded && id === this.yearId) this.loaded.set({ ...loaded, rules });
      }),
    );
  }

  /** Unless something else was painted since */
  private forget(key: string, edit: Edit) {
    this.sent.delete(edit);
    if (this.edits().get(key) !== edit) return;
    this.edits.update((edits) => {
      const left = new Map(edits);
      left.delete(key);
      return left;
    });
  }
}
