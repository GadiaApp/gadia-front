import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  AeActions,
  AeBadge,
  AeBanner,
  AeBulkActionBar,
  AeButton,
  AeCell,
  AeDataTable,
  AeEmptyState,
  AeIconButton,
  AeInput,
  AeLine,
  AeLines,
  AeLineText,
  AeSegmentedControl,
  AeSkeletonRows,
  AeToaster,
  ChoiceOption,
  isWideScreen,
  TableColumn,
} from '@gadia/aether-ui';
import {
  AeAbsenceFileChip,
  AeAttendanceChip,
  AeFreshness,
  AeTaskLine,
  AeTaskTile,
} from '@gadia/aether-ui/attendance';
import { forkJoin, Subscription } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { formatClock, formatShortDay } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';
import { listedName, nameOf } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import { EXIT_PLACES } from '../roll-call/roll-call-list';
import {
  addDays,
  fullDay,
  momentOf,
  readDay,
  weekdayOf,
  writeMinute,
} from '../timetable/schedule';
import {
  classOf,
  DayAbsence,
  DayBoard,
  familyText,
  isToHandle,
  isToWarn,
  spanOf,
  stateOf,
  uncalledClasses,
  writeHours,
} from './absence-texts';
import { AnnounceDrawer } from './announce-drawer';
import { AbsenceExport } from './export-dialog';
import { monthBefore, thresholdText } from './half-day-texts';
import { HandleDrawer, ToHandle } from './handle-drawer';
import { LettersDrawer, LetterTopic } from './letters-drawer';
import { NoticeDialog } from './notice-dialog';

export const REFRESH_MS = 20_000;
const SUNDAY = 7;
const DAY_MINUTES = 24 * 60;

type Shown = 'all' | 'warn' | 'todo';
type Waiting = Response<'pupil_absences.to_handle'>;
type Unanswered = Response<'letters.to_remind'>;
type Thresholds = Response<'pupil_follow_up.thresholds'>;

/** On the page of the day: the others come once these are handled */
const MOST_WAITING = 5;
type Uncalled = DayBoard['uncalled'][number]['lesson'];

const FILTERS: ChoiceOption<Shown>[] = [
  { value: 'all', label: 'Tous' },
  { value: 'warn', label: 'À prévenir' },
  { value: 'todo', label: 'À traiter' },
];

const canBeHandled = (absence: DayAbsence): absence is DayAbsence & ToHandle =>
  absence.handling !== null;

const compareNames = (one: string, other: string) =>
  one.localeCompare(other, 'fr', { numeric: true });

/**
 * Who is away on a day, and what the school life still has to do. The current day is read again by
 * itself while the page is visible. When that stops, the page says so: a list that is too short
 * must never look like a school where everybody is there.
 */
@Component({
  selector: 'gadia-absences-of-day',
  imports: [
    AbsenceExport,
    AeAbsenceFileChip,
    AeActions,
    AnnounceDrawer,
    AeAttendanceChip,
    AeBadge,
    AeBanner,
    AeBulkActionBar,
    AeButton,
    AeCell,
    AeDataTable,
    AeEmptyState,
    AeFreshness,
    AeIconButton,
    AeInput,
    AeLine,
    AeLines,
    AeLineText,
    AeSegmentedControl,
    AeSkeletonRows,
    AeTaskLine,
    AeTaskTile,
    HandleDrawer,
    LettersDrawer,
    NoticeDialog,
    PageLayout,
    RouterLink,
  ],
  templateUrl: './day.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AbsencesOfDay {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly toaster = inject(AeToaster);
  private readonly abilities = inject(Abilities);
  protected readonly isWide = isWideScreen();
  protected readonly nameOf = nameOf;
  protected readonly listedName = listedName;
  protected readonly classOf = classOf;
  protected readonly stateOf = stateOf;
  protected readonly counted = counted;
  protected readonly writeMinute = writeMinute;
  protected readonly thresholdText = thresholdText;
  protected readonly formatClock = formatClock;
  protected readonly places = EXIT_PLACES;
  protected readonly filters = FILTERS;

  readonly jour = input<string>();

  protected readonly canHandle = this.abilities.can('attendance.handle');
  protected readonly canCall = this.abilities.can('attendance.call');

  /** A supervisor only follows the current day */
  protected readonly canMove = this.abilities.canAny([
    'attendance.handle',
    'attendance.correct',
  ]);

  private readonly now = signal(momentOf(new Date()));
  protected readonly day = computed(
    () => readDay(this.jour()) ?? this.now().day,
  );
  protected readonly isToday = computed(() => this.day() === this.now().day);
  protected readonly title = computed(() => fullDay(this.day()));

  /** Null until the first answer about this day */
  protected readonly board = signal<DayBoard | null>(null);
  protected readonly problem = signal('');

  /** The last reading failed: what is shown may be too old */
  protected readonly isStale = signal(false);

  protected readonly shown = signal<Shown | null>('all');
  protected readonly className = signal('');
  protected readonly selected = signal<string[]>([]);

  /** As they were when the drawer opened: a later reading must not hide a change */
  protected readonly handled = signal<ToHandle[] | null>(null);
  protected readonly warned = signal<ToHandle[] | null>(null);

  /** What families have explained, on any day of the year */
  private readonly waiting = signal<Waiting | null>(null);
  protected readonly waitingTotal = computed(() => this.waiting()?.total ?? 0);
  protected readonly waitingFirst = computed(() =>
    (this.waiting()?.absences ?? []).slice(0, MOST_WAITING),
  );

  /** Who has reached a threshold in the month of this day or in the one before */
  private readonly thresholds = signal<Thresholds[]>([]);
  protected readonly toFollow = computed(() =>
    this.thresholds().flatMap(({ month, pupils }) =>
      pupils
        .filter(({ handled }) => !handled)
        .map((one) => ({ ...one, month })),
    ),
  );
  protected readonly followFirst = computed(() =>
    this.toFollow().slice(0, MOST_WAITING),
  );
  protected readonly isExporting = signal(false);
  protected readonly isAnnouncing = signal(false);

  /** Families that were warned some days ago and have not answered */
  private readonly unanswered = signal<Unanswered | null>(null);
  protected readonly remindTotal = computed(
    () => this.unanswered()?.total ?? 0,
  );
  protected readonly remindFirst = computed(() =>
    (this.unanswered()?.absences ?? []).slice(0, MOST_WAITING),
  );
  protected readonly topic = signal<LetterTopic | null>(null);

  protected readonly columns: TableColumn[] = [
    { key: 'name', label: 'Élève', pinned: true },
    { key: 'className', label: 'Classe' },
    { key: 'span', label: 'Quand' },
    { key: 'kind', label: 'Situation' },
    ...(this.canHandle
      ? [
          { key: 'family', label: 'Famille' },
          { key: 'state', label: 'Suivi' },
        ]
      : []),
  ];
  protected readonly rowName = ({ pupil }: DayAbsence) => listedName(pupil);

  protected readonly classes = computed(() =>
    [
      ...new Set(
        (this.board()?.absences ?? []).map(({ pupil }) => classOf(pupil)),
      ),
    ].sort(compareNames),
  );
  protected readonly rows = computed(() => {
    const [className, shown] = [this.className(), this.shown()];
    return (this.board()?.absences ?? []).filter(
      (absence) =>
        (!className || classOf(absence.pupil) === className) &&
        (shown !== 'todo' || isToHandle(absence)) &&
        (shown !== 'warn' || isToWarn(absence)),
    );
  });
  /** A roll call has already confirmed the others: they are in the list of the absents */
  protected readonly announced = computed(() => {
    const { announced = [], absences = [] } = this.board() ?? {};
    const away = new Set(absences.map(({ pupil }) => pupil.id));
    return announced.filter(({ pupil }) => !away.has(pupil.id));
  });
  protected readonly toWarn = computed(() =>
    (this.board()?.absences ?? []).filter(
      (absence): absence is DayAbsence & ToHandle =>
        canBeHandled(absence) && isToWarn(absence),
    ),
  );
  protected readonly chosen = computed(() => {
    const selected = new Set(this.selected());
    return this.rows().filter(
      (absence): absence is DayAbsence & ToHandle =>
        selected.has(absence.id) && canBeHandled(absence),
    );
  });

  /** A pupil who comes back and goes away again has two absences */
  protected readonly heading = computed(() => {
    const pupils = new Set(
      (this.board()?.absences ?? []).map(({ pupil }) => pupil.id),
    );
    return counted(pupils.size, 'absent');
  });
  protected readonly progress = computed(() => {
    const { called = 0, begun = 0 } = this.board() ?? {};
    return `${counted(called, 'appel reçu', 'appels reçus')} pour ${counted(begun, 'cours commencé', 'cours commencés')}`;
  });
  protected readonly missingClasses = computed(() =>
    listed(uncalledClasses(this.board()?.uncalled ?? [])),
  );
  protected readonly empty = computed(() => {
    const { called = 0, begun = 0 } = this.board() ?? {};
    if (begun === 0 && this.day() < this.now().day)
      return {
        icon: 'calendar-blank',
        heading: 'Aucun cours ce jour-là',
        text: 'Choisissez un autre jour.',
      } as const;
    if (called === 0)
      return {
        icon: 'sun-horizon',
        heading: 'Aucun appel pour l’instant',
        text: 'On ne sait pas encore qui est là. Les appels arriveront ici.',
      } as const;
    return {
      icon: 'check-circle',
      heading: 'Aucun absent dans les appels reçus',
      text: this.progress() + '.',
    } as const;
  });

  private pending = Subscription.EMPTY;
  private pendingWaiting = Subscription.EMPTY;
  private pendingThresholds = Subscription.EMPTY;
  private pendingUnanswered = Subscription.EMPTY;

  constructor() {
    effect((onCleanup) => {
      this.day();
      untracked(() => {
        this.board.set(null);
        this.handled.set(null);
        this.warned.set(null);
        this.topic.set(null);
        this.selected.set([]);
        this.className.set('');
        this.load();
        this.loadFollowUps();
      });
      onCleanup(() => {
        this.pending.unsubscribe();
        this.pendingWaiting.unsubscribe();
        this.pendingThresholds.unsubscribe();
        this.pendingUnanswered.unsubscribe();
      });
    });
    const isVisible = () => document.visibilityState !== 'hidden';
    const refresh = () => {
      this.now.set(momentOf(new Date()));
      if (isVisible() && this.isToday()) this.load(true);
    };
    const comeBack = () => {
      if (isVisible()) this.load();
    };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', comeBack);
    window.addEventListener('online', comeBack);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', comeBack);
      window.removeEventListener('online', comeBack);
    });
  }

  /** A reading that nobody asked for does not keep the session open */
  protected load(isQuiet = false) {
    const sent = { params: { day: this.day() } };
    this.loadWaiting(isQuiet);
    this.pending.unsubscribe();
    const answer = isQuiet
      ? this.api.callQuietly('attendance.day', sent)
      : this.api.call('attendance.day', sent);
    this.pending = answer.subscribe({
      next: (board) => {
        this.board.set(board);
        this.isStale.set(false);
        this.problem.set('');
      },
      error: (failure: ApiFailure) => {
        this.isStale.set(this.board() !== null);
        this.problem.set(describeFailure(failure));
      },
    });
  }

  /** The day tells its own failures: the last list stays meanwhile */
  private loadWaiting(isQuiet: boolean) {
    if (!this.canHandle) return;
    this.pendingWaiting.unsubscribe();
    const answer = isQuiet
      ? this.api.callQuietly('pupil_absences.to_handle')
      : this.api.call('pupil_absences.to_handle');
    this.pendingWaiting = answer.subscribe({
      next: (waiting) => this.waiting.set(waiting),
      error: () => undefined,
    });
  }

  /** They only change with what is decided: the page does not read them every time */
  private loadFollowUps() {
    if (!this.canHandle) return;
    const months = [this.day().slice(0, 7), monthBefore(this.day())];
    this.pendingThresholds.unsubscribe();
    this.pendingThresholds = forkJoin(
      months.map((month) =>
        this.api.call('pupil_follow_up.thresholds', { params: { month } }),
      ),
    ).subscribe({
      next: (thresholds) => this.thresholds.set(thresholds),
      error: () => undefined,
    });
    this.pendingUnanswered.unsubscribe();
    this.pendingUnanswered = this.api.call('letters.to_remind').subscribe({
      next: (unanswered) => this.unanswered.set(unanswered),
      error: () => undefined,
    });
  }

  /** On a phone, no box can be ticked: the message is for all of them */
  protected chooseToWarn() {
    if (!this.isWide()) return this.warned.set(this.toWarn());
    this.className.set('');
    this.shown.set('warn');
    this.selected.set(this.toWarn().map(({ id }) => id));
  }

  protected goTo(day: string | null) {
    void this.router.navigate([], {
      queryParams: { jour: day === this.now().day ? null : day },
    });
  }

  protected move(count: -1 | 1) {
    const next = addDays(this.day(), count);
    this.goTo(weekdayOf(next) === SUNDAY ? addDays(next, count) : next);
  }

  protected filterClass(name: string) {
    this.className.set(name);
    this.selected.set([]);
  }

  protected filterShown(shown: Shown | null) {
    this.shown.set(shown);
    this.selected.set([]);
  }

  protected open(absence: DayAbsence) {
    if (canBeHandled(absence)) this.handled.set([absence]);
  }

  protected finish(text: string) {
    this.handled.set(null);
    this.warned.set(null);
    this.isAnnouncing.set(false);
    this.topic.set(null);
    this.selected.set([]);
    this.toaster.show(text, { tone: 'success' });
    this.load();
    this.loadFollowUps();
  }

  protected finishExport(text: string) {
    this.isExporting.set(false);
    this.toaster.show(text);
  }

  protected writeAbout(absences: ToHandle[]) {
    const pupils = new Map(absences.map(({ pupil }) => [pupil.id, pupil]));
    this.topic.set({ absences, pupils: [...pupils.values()] });
  }

  protected remindAll() {
    this.writeAbout(this.unanswered()?.absences ?? []);
  }

  protected warnedOn({ handling }: Unanswered['absences'][number]) {
    return `prévenue le ${formatShortDay(handling.warnedAt!.slice(0, 10))}`;
  }

  protected openWaiting(absence: Waiting['absences'][number]) {
    this.handled.set([absence]);
  }

  protected dayOf({
    date,
    startMinute,
    endMinute,
  }: Waiting['absences'][number]) {
    return `${fullDay(date)}, ${writeHours(startMinute, endMinute).toLowerCase()}`;
  }

  /** What the family or a colleague has said of the end of an absence that goes on */
  private returnOf({ pupil, startMinute, isOver }: DayAbsence) {
    if (isOver || !this.isToday()) return '';
    const said = (this.board()?.announced ?? [])
      .filter((one) => one.pupil.id === pupil.id)
      .flatMap(({ hours }) => hours)
      .find((one) => one.startMinute <= startMinute);
    if (!said || said.endMinute <= this.now().minute) return '';
    return said.endMinute === DAY_MINUTES
      ? 'pour la journée'
      : `retour prévu à ${writeMinute(said.endMinute)}`;
  }

  protected hoursOf({ hours }: DayBoard['announced'][number]) {
    return listed(
      hours.map(({ startMinute, endMinute }) =>
        startMinute === 0 && endMinute === DAY_MINUTES
          ? 'toute la journée'
          : writeHours(startMinute, endMinute).toLowerCase(),
      ),
    );
  }

  protected familyOf(absence: DayAbsence) {
    return familyText(absence, this.now());
  }

  protected spanOf(absence: DayAbsence) {
    const span = spanOf(absence, this.now());
    const back = this.returnOf(absence);
    return back ? `${span}, ${back}` : span;
  }

  protected namesOf({ groups, subject }: Uncalled) {
    return [listed(groups.map(({ name }) => name)), subject.name]
      .filter(Boolean)
      .join(', ');
  }

  protected detailOf({ startMinute, rooms, teachers }: Uncalled) {
    return [
      `Commencé à ${writeMinute(startMinute)}`,
      listed(rooms.map(({ name }) => name)),
      listed(teachers.map(nameOf)),
    ]
      .filter(Boolean)
      .join(', ');
  }
}
