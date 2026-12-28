import {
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
} from '@angular/core';
import {
  AeBanner,
  AeButton,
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
  DetailState,
} from '@gadia/aether-ui/timetable';
import { Subscription } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure } from '@core/api-client';
import { injectChange } from '@shared/change';

import { peopleOf } from '../today/day-texts';
import { MoveForm } from '../today/move-form';
import {
  factsOf,
  limitOf,
  OpenLesson,
  statusOf,
  titleOf,
  whenOf,
} from './lesson-texts';
import { RoomStep } from './room-step';
import { Lesson, momentOf, OwnerKind, writeMoment } from './schedule';

type Step = OpenLesson['actions'][number];

const STEPS: Record<Step, string> = {
  rooms: 'Changer de salle',
  move: 'Déplacer ou échanger',
  cancel: 'Annuler ce cours ?',
  restore: 'Revenir au cours normal ?',
};

/**
 * A timetable, and the detail of the lesson that is open in it. Everybody reads what the
 * timetable already says. Only those who can change a lesson ask the API for more, and see what
 * they can do.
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
    AeNotifyBlock,
    MoveForm,
    RoomStep,
  ],
  template: `
    <ae-detail-layout
      [open]="lesson() !== null"
      [key]="lesson()?.id ?? null"
      [heading]="heading()"
      [subtitle]="subtitle()"
      [status]="status()"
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
            @case ('move') {
              <gadia-move-form
                #form
                onlyMoves
                [lesson]="dayLesson()!"
                [shownAt]="open()!.shownAt"
                [seenAt]="seenAt()"
                (retried)="load()"
                (done)="finish('Cours ' + $event + '.')"
              />
              <button
                aeButton
                variant="primary"
                class="self-start"
                [disabled]="!form.isReady()"
                [loading]="form.change.sending()"
                (click)="form.save()"
              >
                Enregistrer
              </button>
            }
            @case (null) {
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
              <p class="ae-ui">
                @if (step() === 'cancel') {
                  Il restera dans l’emploi du temps, barré, avec le mot
                  «&nbsp;Annulé&nbsp;». Vous pourrez revenir en arrière.
                } @else {
                  Le cours reprend son heure, son professeur et sa salle de
                  l’emploi du temps.
                }
              </p>
              <ae-notify-block
                [people]="peopleOf([open()!.lesson])"
                [seenAt]="seenAt()"
                [(urgent)]="isUrgent"
              />
              <button
                aeButton
                class="self-start"
                [variant]="step() === 'cancel' ? 'danger' : 'primary'"
                [loading]="change.sending()"
                (click)="confirm()"
              >
                {{
                  step() === 'cancel'
                    ? 'Annuler ce cours'
                    : 'Revenir au cours normal'
                }}
              </button>
            }
          }
        }
      </ng-template>
      @if (step() === null && buttons().length) {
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
  readonly closed = output<void>();

  /** The timetable has to be read again */
  readonly changed = output<void>();

  protected readonly step = signal<Step | null>(null);
  protected readonly isUrgent = signal(false);

  /** Null while it is read, and for those who only read */
  protected readonly open = signal<OpenLesson | null>(null);
  private readonly failure = signal<ApiFailure | null>(null);
  private pending = Subscription.EMPTY;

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
  protected readonly status = computed(() => {
    const lesson = this.current();
    return lesson ? statusOf(lesson, this.owner()) : undefined;
  });
  protected readonly color = computed(() => {
    const { subject } = this.lesson() ?? {};
    return subject
      ? subjectClass(subject.shortName ?? subject.name, subject.colour)
      : '';
  });
  protected readonly facts = computed(() => {
    const lesson = this.current();
    return lesson
      ? factsOf(lesson, this.owner(), this.open()?.lesson.pupilCount)
      : [];
  });
  protected readonly note = computed(() => {
    const open = this.open();
    if (!open) return '';
    return (
      limitOf(open) ||
      'Un changement ne vaut que pour ce cours. L’emploi du temps de l’année ne change pas.'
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

  /** On a phone, moving a lesson needs more room than there is */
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
      ] as const
    ).filter(({ step }) => this.can(step)),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.pending.unsubscribe());
    effect(() => {
      const id = this.lesson()?.id;
      untracked(() => {
        if (id === this.openId) return;
        this.openId = id;
        this.step.set(null);
        this.open.set(null);
        this.failure.set(null);
        if (id) this.load();
      });
    });
  }

  private openId: string | undefined;

  protected can(step: Step) {
    const isShown = step !== 'move' || this.isWide();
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

  protected finish(text: string) {
    this.toaster.show(text, { tone: 'success' });
    this.step.set(null);
    this.load();
    this.changed.emit();
  }

  protected confirm() {
    const { id, version } = this.open()!.lesson;
    const request = {
      params: { id },
      body: { version, isUrgent: this.isUrgent() },
    };
    if (this.step() === 'cancel') {
      this.change.send(this.api.call('day_changes.cancel', request), () =>
        this.finish('Cours annulé.'),
      );
      return;
    }
    this.change.send(this.api.call('day_changes.restore', request), () =>
      this.finish('Le cours est revenu à la normale.'),
    );
  }
}
