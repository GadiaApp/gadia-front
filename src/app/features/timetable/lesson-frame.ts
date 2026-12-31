import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeMenu,
  AeMenuItem,
  AePanelTrigger,
  AeToaster,
  isWideScreen,
  subjectClass,
} from '@gadia/aether-ui';
import {
  AeNotifyBlock,
  AeDetailActions,
  AeDetailBody,
  AeDetailLayout,
  AeFactList,
  DetailFact,
  DetailState,
} from '@gadia/aether-ui/timetable';
import { Subscription } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure } from '@core/api-client';
import { injectChange } from '@shared/change';
import { counted } from '@shared/texts';

import { BACK_TO_NORMAL, peopleOf } from '../today/day-texts';
import { MoveForm } from '../today/move-form';
import { HoursStep } from './hours-step';
import { JoinStep } from './join-step';
import {
  factsOf,
  limitOf,
  OpenLesson,
  statusesOf,
  StepResult,
  titleOf,
  whenOf,
} from './lesson-texts';
import { NoteStep } from './note-step';
import { RoomChoiceStep } from './room-choice-step';
import { RoomStep } from './room-step';
import { Lesson, momentOf, OwnerKind, writeMoment } from './schedule';
import { TeachersStep } from './teachers-step';

/** What the API lets those who change the timetable do, and what a teacher does alone */
type Step = OpenLesson['actions'][number] | 'choose_room';

type Confirmed = Extract<Step, 'cancel' | 'restore' | 'remove'>;

const STEPS: Record<Step, string> = {
  rooms: 'Changer de salle',
  choose_room: 'Salle de ce cours',
  teachers: 'Professeurs de ce cours',
  move: 'Déplacer ou échanger',
  hours: 'Changer les heures',
  join: 'Réunir avec un autre cours',
  note: 'Mot aux élèves',
  cancel: 'Annuler ce cours ?',
  restore: 'Revenir au cours normal ?',
  remove: 'Supprimer ce cours ajouté ?',
};

/** What needs no other choice than yes: what it does, and the word of the button */
const QUESTIONS: Record<Confirmed, { text: string; action: string }> = {
  cancel: {
    text: 'Il restera dans l’emploi du temps, barré, avec le mot « Annulé ». Vous pourrez revenir en arrière.',
    action: 'Annuler ce cours',
  },
  restore: {
    text: BACK_TO_NORMAL,
    action: 'Revenir au cours normal',
  },
  remove: {
    text: 'Il disparaît de l’emploi du temps. Les cours qu’il remplaçait reviennent.',
    action: 'Supprimer ce cours',
  },
};

const DONE: Record<Confirmed, string> = {
  cancel: 'Cours annulé.',
  restore: 'Le cours est revenu à la normale.',
  remove: 'Cours supprimé.',
};

/** On a phone, there is not enough room to choose these */
const NEEDS_ROOM: Step[] = ['move', 'teachers', 'hours', 'join'];

/** The hours are already under the heading of the small box, unless they were others */
const isNews = ({ label, was }: DetailFact) => label !== 'Horaire' || !!was;

const isConfirmed = (step: Step | null): step is Confirmed =>
  step !== null && step in QUESTIONS;

/**
 * A timetable, and the detail of the lesson that is open in it. Everybody reads what the
 * timetable already says, in a small box next to the lesson. Those who can act on the lesson have
 * the drawer instead. Only those who can change it ask the API for more.
 */
@Component({
  selector: 'gadia-lesson-frame',
  imports: [
    AeBanner,
    AeButton,
    AeDetailActions,
    AeDetailBody,
    AeDetailLayout,
    AeFactList,
    AeMenu,
    AeMenuItem,
    AeNotifyBlock,
    AePanelTrigger,
    HoursStep,
    JoinStep,
    MoveForm,
    NoteStep,
    RoomChoiceStep,
    RoomStep,
    TeachersStep,
  ],
  template: `
    <ae-detail-layout
      [kind]="canAct() ? 'drawer' : 'popover'"
      [width]="step() === 'move' ? '60rem' : undefined"
      [open]="lesson() !== null"
      [origin]="origin()"
      (returned)="returned.emit()"
      [heading]="heading()"
      [subtitle]="subtitle()"
      [statuses]="statuses()"
      [colorClass]="color()"
      [state]="state()"
      [step]="stepName()"
      (back)="step.set(null)"
      (closed)="closed.emit()"
      (retried)="load()"
    >
      <ng-content />
      <ng-template aeDetail>
        @if (lesson(); as shown) {
          @switch (step()) {
            @case ('rooms') {
              <gadia-room-step
                [lesson]="open()!.lesson"
                [seenAt]="seenAt()"
                [canMove]="can('move')"
                (moved)="step.set('move')"
                (done)="finish($event)"
              />
            }
            @case ('teachers') {
              <gadia-teachers-step
                [lesson]="open()!.lesson"
                [seenAt]="seenAt()"
                (done)="finish($event)"
              />
            }
            @case ('hours') {
              <gadia-hours-step
                [lesson]="open()!.lesson"
                [seenAt]="seenAt()"
                (done)="finish($event)"
              />
            }
            @case ('join') {
              <gadia-join-step
                [lesson]="open()!.lesson"
                [seenAt]="seenAt()"
                (done)="finish($event)"
              />
            }
            @case ('choose_room') {
              <gadia-room-choice-step
                [lesson]="shown"
                (done)="finish($event)"
              />
            }
            @case ('note') {
              <gadia-note-step [lessonId]="shown.id" (done)="finish($event)" />
            }
            @case ('move') {
              <gadia-move-form
                onlyMoves
                [lesson]="dayLesson()!"
                [shownAt]="open()!.shownAt"
                [seenAt]="seenAt()"
                (retried)="load()"
                (done)="finish({ text: 'Cours ' + $event + '.', left: '' })"
              />
            }
            @case (null) {
              @if (left()) {
                <ae-banner
                  tone="warning"
                  heading="Certains cours n’ont pas changé"
                >
                  {{ left() }}
                </ae-banner>
              }
              @if (newer()) {
                <ae-banner tone="info" heading="Ce cours vient de changer">
                  Vous voyez la version à jour. Votre page n’a pas bougé.
                </ae-banner>
              }
              <ae-fact-list [facts]="facts()" />
              @if (note()) {
                <p class="ae-ui ae-muted">{{ note() }}</p>
              }
            }
            @default {
              @if (change.problem()) {
                <ae-banner tone="danger">{{ change.problem() }}</ae-banner>
              }
              <p class="ae-ui">{{ question()?.text }}</p>
              <ae-notify-block
                [people]="peopleOf([open()!.lesson])"
                [seenAt]="seenAt()"
                [(urgent)]="isUrgent"
              />
              <button
                aeButton
                class="self-start"
                [variant]="step() === 'restore' ? 'primary' : 'danger'"
                [loading]="change.sending()"
                (click)="confirm()"
              >
                {{ question()?.action }}
              </button>
            }
          }
        }
      </ng-template>
      @if (moveForm(); as form) {
        <ng-template aeDetailActions>
          <button
            aeButton
            variant="primary"
            [disabled]="!form.isReady()"
            [loading]="form.change.sending()"
            (click)="form.save()"
          >
            Enregistrer
          </button>
        </ng-template>
      } @else if (step() === null && buttons().length) {
        <ng-template aeDetailActions>
          @for (button of buttons(); track button.step) {
            <button
              aeButton
              [variant]="button.variant"
              (click)="step.set(button.step)"
            >
              {{ button.label }}
            </button>
          }
          @if (others().length) {
            <button aeButton icon="dots-three" [aePanelTrigger]="more">
              Autres actions
            </button>
            <ae-menu #more label="Autres actions sur ce cours">
              @for (other of others(); track other.step) {
                <button aeMenuItem (click)="more.close(); step.set(other.step)">
                  {{ other.label }}
                </button>
              }
            </ae-menu>
          }
        </ng-template>
      }
    </ae-detail-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LessonFrame {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  private readonly isWide = isWideScreen();
  private readonly canChange = inject(Abilities).can('timetable.change');
  protected readonly change = injectChange();
  protected readonly peopleOf = peopleOf;

  /** The one that is open, as the timetable shows it */
  readonly lesson = input.required<Lesson | null>();
  readonly owner = input.required<OwnerKind>();

  /** The person who reads gives these lessons */
  readonly isMine = input(false, { transform: booleanAttribute });
  /** The list that the lesson was picked in, such as "Les 3 cours" */
  readonly origin = input<string>();
  readonly returned = output<void>();
  readonly closed = output<void>();

  /** The timetable has to be read again */
  readonly changed = output<void>();

  protected readonly step = signal<Step | null>(null);
  protected readonly moveForm = viewChild(MoveForm);
  protected readonly isUrgent = signal(false);

  /** Null while it is read, and for those who only read */
  protected readonly open = signal<OpenLesson | null>(null);
  private readonly failure = signal<ApiFailure | null>(null);
  private pending = Subscription.EMPTY;
  private readonly canNote = inject(Abilities).can('lesson.note');
  private readonly canChoose = inject(Abilities).can('lesson.room');

  /** What the last change could not do. It stays until something else is done. */
  protected readonly left = signal('');
  protected readonly question = computed(() => {
    const step = this.step();
    return isConfirmed(step) ? QUESTIONS[step] : null;
  });

  /** What the API knows is newer than what the timetable shows */
  private readonly current = computed<Lesson | null>(() => {
    const [shown, open] = [this.lesson(), this.open()];
    return shown && open?.lesson.id === shown.id
      ? { ...shown, ...open.lesson }
      : shown;
  });
  protected readonly dayLesson = computed(() => {
    const open = this.open();
    return (
      open && {
        ...open.lesson,
        absentTeacherIds: [],
        closedRoomIds: [],
        changedBy: null,
        changedAt: null,
        shownAt: null,
      }
    );
  });
  protected readonly newer = computed(() => {
    const [shown, now] = [this.lesson(), this.current()];
    return (
      !!shown &&
      !!now &&
      JSON.stringify(factsOf(shown, this.owner())) !==
        JSON.stringify(factsOf(now, this.owner()))
    );
  });

  protected readonly heading = computed(() => {
    const lesson = this.current();
    return lesson ? titleOf(lesson, this.owner()) : '';
  });
  protected readonly subtitle = computed(() => {
    const lesson = this.current();
    return lesson ? whenOf(lesson) : undefined;
  });
  protected readonly statuses = computed(() => {
    const lesson = this.current();
    return lesson ? statusesOf(lesson, this.owner()) : [];
  });
  protected readonly color = computed(() => {
    const { subject } = this.lesson() ?? {};
    return subject
      ? subjectClass(subject.shortName ?? subject.name, subject.colour)
      : '';
  });
  protected readonly facts = computed(() => {
    const lesson = this.current();
    if (!lesson) return [];
    const facts = factsOf(lesson, this.owner(), this.open()?.lesson.pupilCount);
    return this.canAct() ? facts : facts.filter(isNews);
  });
  protected readonly note = computed(() => {
    const open = this.open();
    if (!open) return '';
    return (
      limitOf(open) ||
      'Un changement ne vaut que pour ce cours, sauf si vous choisissez une date de fin.'
    );
  });
  protected readonly state = computed<DetailState>(() => {
    const failure = this.failure();
    if (failure)
      return failure.code === 'E_LESSON_NOT_FOUND' ? 'ready' : 'error';
    return this.canChange && !this.open() ? 'loading' : 'ready';
  });
  protected readonly stepName = computed(() => {
    const step = this.step();
    return step ? STEPS[step] : undefined;
  });
  protected readonly seenAt = computed(() => {
    const shownAt = this.open()?.shownAt;
    return shownAt ? writeMoment(shownAt, momentOf(new Date())) : undefined;
  });

  /** What people do most is in sight, and the rest is in a menu */
  protected readonly buttons = computed(() =>
    (
      [
        { step: 'rooms', label: 'Changer de salle', variant: 'primary' },
        { step: 'move', label: 'Déplacer ou échanger', variant: 'secondary' },
        {
          step: 'restore',
          label: 'Revenir au cours normal',
          variant: 'secondary',
        },
        { step: 'cancel', label: 'Annuler ce cours', variant: 'secondary' },
        {
          step: 'choose_room',
          label: this.roomAction(),
          variant: this.isAwaited() ? 'primary' : 'secondary',
        },
        ...(this.isOwn()
          ? ([
              {
                step: 'note',
                label: 'Écrire un mot',
                variant: this.isAwaited() ? 'secondary' : 'primary',
              },
            ] as const)
          : []),
      ] as const
    ).filter(({ step }) => this.can(step)),
  );
  protected readonly others = computed(() =>
    this.isOwn()
      ? []
      : (
          [
            { step: 'teachers', label: 'Changer les professeurs' },
            { step: 'hours', label: 'Changer les heures' },
            { step: 'join', label: 'Réunir avec un autre cours' },
            { step: 'note', label: 'Écrire un mot aux élèves' },
            { step: 'remove', label: 'Supprimer ce cours' },
          ] as const
        ).filter(({ step }) => this.can(step)),
  );

  /** Nobody knows the room yet, and the timetable only gives its type */
  private readonly isAwaited = computed(() => {
    const lesson = this.current();
    return !!lesson?.roomType && !lesson.rooms.length;
  });
  private readonly roomAction = computed(() => {
    if (!this.isAwaited()) return 'Changer de salle';
    return this.current()?.isRoomPending
      ? 'Confirmer la salle'
      : 'Choisir la salle';
  });

  /** What a teacher can do on their own lesson without any other right, until it is over */
  private readonly ownSteps = computed<Step[]>(() => {
    if (!this.isOwn()) return [];
    return [
      ...(this.canNote ? (['note'] as const) : []),
      ...(this.canChoose && this.lesson()?.roomType
        ? (['choose_room'] as const)
        : []),
    ];
  });

  private readonly isOwn = computed(() => {
    const lesson = this.lesson();
    if (this.canChange || !this.isMine() || !lesson) return false;
    const { day, minute } = momentOf(new Date());
    const isOver =
      lesson.date < day || (lesson.date === day && lesson.endMinute <= minute);
    return !lesson.isCancelled && !lesson.isAway && !isOver;
  });

  protected readonly canAct = computed(
    () => this.canChange || this.ownSteps().length > 0,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.pending.unsubscribe());
    effect(() => {
      const id = this.lesson()?.id;
      untracked(() => {
        if (id === this.openId) return;
        this.openId = id;
        this.step.set(null);
        this.left.set('');
        this.open.set(null);
        this.failure.set(null);
        if (id) this.load();
      });
    });
  }

  private openId: string | undefined;

  protected can(step: Step) {
    if (this.ownSteps().includes(step)) return true;
    if (step === 'choose_room') return false;
    const isShown = !NEEDS_ROOM.includes(step) || this.isWide();
    return isShown && !!this.open()?.actions.includes(step);
  }

  protected load() {
    const id = this.lesson()?.id;
    this.pending.unsubscribe();
    this.failure.set(null);
    this.change.problem.set('');
    this.isUrgent.set(false);
    if (!id || !this.canChange) return;
    this.pending = this.api.call('days.lesson', { params: { id } }).subscribe({
      next: (open) => this.open.set(open),
      error: (failure: ApiFailure) => this.failure.set(failure),
    });
  }

  protected finish({ text, left }: StepResult) {
    this.toaster.show(text, { tone: 'success' });
    this.left.set(left);
    this.step.set(null);
    this.load();
    this.changed.emit();
  }

  protected confirm() {
    const step = this.step();
    if (!isConfirmed(step)) return;
    const { id, version } = this.open()!.lesson;
    const request = {
      params: { id },
      body: { version, isUrgent: this.isUrgent() },
    };
    const sent = {
      cancel: () => this.api.call('day_changes.cancel', request),
      restore: () => this.api.call('day_changes.restore', request),
      remove: () => this.api.call('day_changes.remove', request),
    }[step];
    this.change.send(sent(), ({ keptCancelled }) =>
      this.finish({
        text: DONE[step],
        left: keptCancelled.length
          ? `${counted(keptCancelled.length, 'cours remplacé reste annulé', 'cours remplacés restent annulés')} : le professeur, la salle ou les élèves sont pris à cette heure.`
          : '',
      }),
    );
  }
}
