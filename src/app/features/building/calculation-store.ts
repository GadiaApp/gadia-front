import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import { AeToaster } from '@gadia/aether-ui';
import { forkJoin, Subscription } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';

import {
  Calculation,
  Levels,
  Names,
  Protected,
  RuleFamily,
  Solver,
  SolverCheck,
} from './calculation-texts';
import { isUnderWay } from './calculation-view';
import { Board, Choices, DraftBook } from './draft-texts';

export type Keeps = 'locked' | 'placed';

export interface Request {
  keeps: Keeps;
  maxSeconds: number;
  levels: Levels;

  /** Families of rules that this calculation can break */
  relaxed: RuleFamily[];

  /** With somebody in it, the draft is improved instead of being calculated again */
  protects: Protected[];
}

const POLL_MS = 3000;

/** Somebody else's calculation: only its end matters here */
const BUSY_POLL_MS = 15_000;

/** After this many silent answers in a row, the page says that it has no news */
const MOST_MISSES = 3;

/**
 * The calculation of a draft: what the solver says of it before, while it works and after.
 * Everything is kept by the API, so the page can be closed and opened again.
 */
@Injectable()
export class CalculationStore {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);

  private readonly loaded = signal<{
    board: Board;
    choices: Choices;
    roomTypes: Response<'room_types.index'>;
  } | null>(null);
  readonly solver = signal<Solver | null>(null);

  /** Null when this draft was never calculated */
  readonly last = signal<Calculation | null>(null);
  readonly problem = signal('');
  readonly sending = signal(false);

  /** Null while the solver checks, or when it does not answer */
  readonly check = signal<SolverCheck | null>(null);
  readonly checkFailure = signal<ApiFailure | null>(null);
  readonly hasNoNews = signal(false);

  readonly isReady = computed(() => !!this.loaded() && !!this.solver());
  readonly book = computed(() => {
    const loaded = this.loaded();
    return loaded && new DraftBook(loaded.board, loaded.choices);
  });
  readonly names = computed<Names | null>(() => {
    const [book, loaded] = [this.book(), this.loaded()];
    if (!book || !loaded) return null;
    const { board, roomTypes } = loaded;
    const types = new Map(roomTypes.map(({ id, name }) => [id, name]));
    const isEveryWeek = board.lessons.every(({ weeks }) => weeks === 'all');
    return {
      weekCount: isEveryWeek ? 1 : 2,
      lesson: (id) => {
        const lesson = book.lessons.get(id);
        return lesson ? book.nameOf(lesson) : 'une séance retirée depuis';
      },
      person: book.personName,
      group: (id) => book.groupName(id),
      room: book.roomName,
      roomType: (id) => types.get(id) ?? 'ce type',
    };
  });

  private draftId = '';
  private misses = 0;
  private reading = Subscription.EMPTY;
  private checking = Subscription.EMPTY;
  private timer = 0;

  constructor() {
    const comeBack = () => this.plan(0);
    document.addEventListener('visibilitychange', comeBack);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', comeBack);
      this.forget();
    });
  }

  open(draftId: string) {
    this.forget();
    this.draftId = draftId;
    this.loaded.set(null);
    this.solver.set(null);
    this.last.set(null);
    this.load();
  }

  load() {
    const params = { id: this.draftId };
    this.problem.set('');
    this.reading.unsubscribe();
    this.reading = forkJoin({
      board: this.api.call('lessons.index', { params }),
      choices: this.api.call('schedules.choices'),
      roomTypes: this.api.call('room_types.index'),
      solver: this.api.call('calculations.solver'),
      last: this.api.call('calculations.last', { params }),
    }).subscribe({
      next: ({ solver, last, ...loaded }) => {
        this.loaded.set(loaded);
        this.solver.set(solver);
        this.last.set(last);
        this.plan();
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  /** Asks the solver whether the draft contradicts itself, or cannot be improved */
  verify(keeps: Keeps, relaxed: RuleFamily[] = [], protects: Protected[] = []) {
    this.checking.unsubscribe();
    this.check.set(null);
    this.checkFailure.set(null);
    this.checking = this.api
      .call('solver.check', {
        params: { id: this.draftId },
        body: { keeps, relaxed, protects },
      })
      .subscribe({
        next: (check) => this.check.set(check),
        error: (failure: ApiFailure) => this.checkFailure.set(failure),
      });
  }

  start(request: Request) {
    if (this.sending()) return;
    this.sending.set(true);
    const params = { id: this.draftId };
    this.api.call('calculations.create', { params, body: request }).subscribe({
      next: () => this.sending.set(false),
      error: (failure: ApiFailure) => this.fail(failure),
      complete: () => this.load(),
    });
  }

  stop() {
    this.act('calculations.stop', () => this.load());
  }

  remove(done: () => void) {
    this.act('calculations.remove', done);
  }

  accept(name: string, done: (id: string) => void) {
    const last = this.last();
    if (!last || this.sending()) return;
    this.sending.set(true);
    this.api
      .call('calculations.accept', { params: { id: last.id }, body: { name } })
      .subscribe({
        next: ({ id }) => {
          this.sending.set(false);
          done(id);
        },
        error: (failure: ApiFailure) => this.fail(failure),
      });
  }

  private act(
    route: 'calculations.stop' | 'calculations.remove',
    done: () => void,
  ) {
    const last = this.last();
    if (!last || this.sending()) return;
    this.sending.set(true);
    this.api.call(route, { params: { id: last.id } }).subscribe({
      next: () => {
        this.sending.set(false);
        done();
      },
      error: (failure: ApiFailure) => this.fail(failure),
    });
  }

  private fail(failure: ApiFailure) {
    this.sending.set(false);
    this.toaster.show(describeFailure(failure), { tone: 'danger' });
    if (failure.kind === 'refused') this.load();
  }

  /** The next news, only while there is something to follow and somebody to read it */
  private plan(delay?: number) {
    clearTimeout(this.timer);
    if (document.visibilityState === 'hidden') return;
    const last = this.last();
    if (last && isUnderWay(last))
      this.timer = setTimeout(() => this.follow(), delay ?? POLL_MS);
    else if (this.solver()?.busy)
      this.timer = setTimeout(
        () => this.waitForSolver(),
        delay ?? BUSY_POLL_MS,
      );
  }

  private waitForSolver() {
    this.reading.unsubscribe();
    this.reading = this.api.call('calculations.solver').subscribe({
      next: (solver) => {
        this.solver.set(solver);
        this.plan();
      },
      error: () => this.plan(),
    });
  }

  private follow() {
    const params = { id: this.draftId };
    this.reading.unsubscribe();
    this.reading = this.api.call('calculations.last', { params }).subscribe({
      next: (last) => {
        this.misses = 0;
        this.hasNoNews.set(false);
        this.last.set(last);
        if (last && isUnderWay(last)) this.plan();
        else this.waitForSolver();
      },
      error: () => {
        this.misses += 1;
        this.hasNoNews.set(this.misses >= MOST_MISSES);
        this.plan();
      },
    });
  }

  private forget() {
    clearTimeout(this.timer);
    this.reading.unsubscribe();
    this.checking.unsubscribe();
  }
}
