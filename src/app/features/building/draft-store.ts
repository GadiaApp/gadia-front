import { computed, inject, Injectable, signal } from '@angular/core';
import { AeToaster } from '@gadia/aether-ui';
import { concatMap, forkJoin, from, last, map, Observable, tap } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';

import { Board, Choices, DraftBook, Issue, Lesson, Slot } from './draft-texts';

/** Where a lesson is, with its rooms */
export interface Position {
  id: string;
  place: {
    weekday: number;
    startMinute: number;
    week?: 'a' | 'b';
  } | null;
  roomIds: string[];
}

interface Step {
  text: string;
  before: Position[];
  after: Position[];
}

const MOVED_MEANWHILE =
  'Un collègue vient de modifier cet emploi du temps. La grille est à jour : refaites votre changement.';

export const positionOf = (lesson: Lesson): Position => ({
  id: lesson.id,
  place:
    lesson.weekday === null || lesson.startMinute === null
      ? null
      : {
          weekday: lesson.weekday,
          startMinute: lesson.startMinute,
          ...(lesson.placedWeek && { week: lesson.placedWeek }),
        },
  roomIds: lesson.roomIds,
});

const writePosition = ({ id, place, roomIds }: Position) =>
  [
    id,
    place?.weekday,
    place?.startMinute,
    place?.week,
    ...[...roomIds].sort(),
  ].join(' ');

/**
 * The draft that is open, its problems, and what can be undone. After each change it is read
 * again: a colleague can work on it too, and only the API knows the rules.
 */
@Injectable()
export class DraftStore {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);

  private readonly loaded = signal<{
    board: Board;
    issues: Issue[];
    slots: Slot[];
    stepsPerHour: number;
    choices: Choices;
  } | null>(null);
  private readonly past = signal<Step[]>([]);
  private readonly future = signal<Step[]>([]);
  private openId = '';
  private yearId = '';

  readonly problem = signal('');
  readonly saving = signal(false);

  readonly book = computed(() => {
    const loaded = this.loaded();
    return loaded && new DraftBook(loaded.board, loaded.choices);
  });
  readonly choices = computed(() => this.loaded()?.choices ?? null);
  readonly slots = computed(() => this.loaded()?.slots ?? []);

  /** How many parts an hour of lesson is cut in */
  readonly stepsPerHour = computed(() => this.loaded()?.stepsPerHour ?? 1);
  readonly issues = computed(() => this.loaded()?.issues ?? []);
  readonly canUndo = computed(() => this.past().length > 0 && !this.saving());
  readonly canRedo = computed(() => this.future().length > 0 && !this.saving());

  open(id: string, yearId: string) {
    if (id === this.openId) return;
    this.openId = id;
    this.yearId = yearId;
    this.loaded.set(null);
    this.forget();
    this.load();
  }

  load() {
    this.problem.set('');
    this.read().subscribe({
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  /** Changes places and rooms, all of them or none */
  move(after: Position[], text: string, done?: () => void) {
    const book = this.book();
    if (!book || this.saving()) return;
    const before = after.map(({ id }) => positionOf(book.lessons.get(id)!));
    this.send(after, text, () => {
      this.past.update((steps) => [...steps, { text, before, after }]);
      this.future.set([]);
      done?.();
    });
  }

  undo() {
    const step = this.past().at(-1);
    if (!step || !this.isStill(step.after)) return;
    this.send(step.before, 'Annulé.', () => {
      this.past.update((steps) => steps.slice(0, -1));
      this.future.update((steps) => [...steps, step]);
    });
  }

  redo() {
    const step = this.future().at(-1);
    if (!step || !this.isStill(step.before)) return;
    this.send(step.after, 'Rétabli.', () => {
      this.future.update((steps) => steps.slice(0, -1));
      this.past.update((steps) => [...steps, step]);
    });
  }

  lock(lessons: Lesson[], isLocked: boolean) {
    const calls = from(lessons).pipe(
      concatMap(({ id, version }) =>
        this.api.call('lessons.update', {
          params: { id },
          body: { version, isLocked },
        }),
      ),
      last(),
    );
    this.change(
      calls,
      isLocked ? 'Séance verrouillée.' : 'Séance déverrouillée.',
    );
  }

  /** Any other change of the draft. What was done before cannot be undone past it */
  change<Answer>(
    call: Observable<Answer>,
    text: string | ((answer: Answer) => string),
    done?: () => void,
  ) {
    if (this.saving()) return;
    this.saving.set(true);
    const saved = call.pipe(
      concatMap((answer) => this.read().pipe(map(() => answer))),
    );
    saved.subscribe({
      next: (answer) => {
        this.saving.set(false);
        const said = typeof text === 'string' ? text : text(answer);
        this.toaster.show(said, { tone: 'success' });
        done?.();
      },
      error: (failure: ApiFailure) => this.recover(failure),
    });
  }

  private send(positions: Position[], text: string, done: () => void) {
    const { lessons } = this.book()!;
    const moves = positions.map((position) => ({
      ...position,
      version: lessons.get(position.id)!.version,
    }));
    this.change(
      this.api.call('lesson_places.move', {
        params: { id: this.openId },
        body: { moves },
      }),
      text,
      done,
    );
  }

  /** A step cannot be undone over what somebody else did since */
  private isStill(positions: Position[]) {
    const lessons = this.book()?.lessons;
    const isSame = positions.every((position) => {
      const lesson = lessons?.get(position.id);
      return (
        lesson && writePosition(positionOf(lesson)) === writePosition(position)
      );
    });
    if (isSame) return true;
    this.forget();
    this.toaster.show(
      'Ces séances ont changé depuis : ce changement ne peut plus être annulé ni rétabli.',
      { tone: 'warning' },
    );
    return false;
  }

  private recover(failure: ApiFailure) {
    this.saving.set(false);
    const isStale = failure.code === 'E_CHANGED_MEANWHILE';
    this.toaster.show(isStale ? MOVED_MEANWHILE : describeFailure(failure), {
      tone: isStale ? 'warning' : 'danger',
    });
    if (failure.kind === 'refused') this.load();
  }

  private forget() {
    this.past.set([]);
    this.future.set([]);
  }

  private read() {
    const id = this.openId;
    const params = { id };
    const known = this.loaded();
    const choices = known
      ? [known.choices]
      : this.api.call('schedules.choices');
    const slots = known
      ? [{ slots: known.slots, stepsPerHour: known.stepsPerHour }]
      : this.api.call('school_hours.slots', { params: { id: this.yearId } });
    return forkJoin({
      board: this.api.call('lessons.index', { params }),
      issues: this.api.call('lesson_places.issues', { params }),
      choices,
      slots,
    }).pipe(
      tap((read) => {
        if (id !== this.openId) return;
        const { slots: hours, stepsPerHour } = read.slots;
        this.loaded.set({ ...read, slots: hours, stepsPerHour });
      }),
    );
  }
}
