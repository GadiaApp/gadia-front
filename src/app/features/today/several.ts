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
import {
  AeActions,
  AeBanner,
  AeBreadcrumbs,
  AeButton,
  AeCheckbox,
  AeEmptyState,
  AeField,
  AeInput,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import { AeNotifyBlock, AePickMany } from '@gadia/aether-ui/timetable';
import { forkJoin, Subscription } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { PageLayout } from '@shared/page-layout';
import { listedName, nameOf } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import { readTime } from '../hours/week-plan';
import { fullDay, momentOf, readDay, writeMinute } from '../timetable/schedule';
import { dayToSettle, titleOf } from './day-texts';

type Lesson = Response<'days.lessons'>['lessons'][number];
type Choices = Response<'schedules.choices'>;

/** The API takes no more at once */
const MOST = 500;

/**
 * Cancels many lessons of a day at once, for a strike or the snow, and brings them back. Every
 * lesson is in the list before anything is written.
 */
@Component({
  selector: 'gadia-several',
  imports: [
    AeActions,
    AeBanner,
    AeBreadcrumbs,
    AeButton,
    AeCheckbox,
    AeEmptyState,
    AeField,
    AeInput,
    AeNotifyBlock,
    AePickMany,
    AeSkeletonRows,
    PageLayout,
  ],
  template: `
    <gadia-page-layout compact>
      <div class="flex flex-col gap-0.5">
        <ae-breadcrumbs [items]="path" />
        <h1 class="ae-pagehead__title">Annuler plusieurs cours</h1>
        <p class="ae-ui ae-muted">{{ fullDay(day()) }}</p>
      </div>
      @if (problem() || change.problem(); as text) {
        <ae-banner tone="danger">
          {{ text }}
          <button aeActions aeButton size="sm" (click)="load()">
            Lire à nouveau
          </button>
        </ae-banner>
      }
      @if (left()) {
        <ae-banner tone="warning" heading="Certains cours restent annulés">
          {{ left() }}
        </ae-banner>
      }
      @if (lessons()) {
        <div class="grid items-start gap-5 lg:grid-cols-[320px_1fr]">
          <section class="ae-card flex flex-col gap-4" aria-label="Quels cours">
            <div class="grid grid-cols-2 gap-3">
              <ae-field label="À partir de">
                <input
                  #first
                  aeInput
                  type="time"
                  [value]="from()"
                  (input)="from.set(first.value)"
                />
              </ae-field>
              <ae-field label="Jusqu’à">
                <input
                  #last
                  aeInput
                  type="time"
                  [value]="to()"
                  (input)="to.set(last.value)"
                />
              </ae-field>
            </div>
            <h2 class="ae-ui ae-strong">Classes et groupes</h2>
            <p class="ae-small ae-muted">
              Sans choix, tous les cours sont dans la liste.
            </p>
            <ae-pick-many
              label="Classes et groupes"
              searchLabel="Chercher une classe"
              [items]="groups()"
              [(chosen)]="groupIds"
            />
            <h2 class="ae-ui ae-strong">Professeurs</h2>
            <ae-pick-many
              label="Professeurs"
              searchLabel="Chercher un professeur"
              [items]="teachers()"
              [(chosen)]="teacherIds"
            />
          </section>
          <section class="ae-card flex flex-col gap-4" aria-labelledby="found">
            <h2 id="found" class="ae-subheading">{{ foundText() }}</h2>
            @if (found().length) {
              <ae-checkbox
                label="Tout choisir"
                [value]="chosen().length === found().length"
                (valueChange)="chooseAll($event)"
              />
              <ul class="flex flex-col gap-1.5">
                @for (one of found(); track one.id) {
                  <li>
                    <ae-checkbox
                      [label]="nameLesson(one)"
                      [hint]="describe(one)"
                      [value]="!leftOutIds().includes(one.id)"
                      (valueChange)="toggle(one.id, $event)"
                    />
                  </li>
                }
              </ul>
              <ae-notify-block
                people="les élèves de ces cours et leurs responsables"
                [(urgent)]="isUrgent"
              />
              <div class="flex flex-wrap gap-2">
                <button
                  aeButton
                  variant="danger"
                  [disabled]="!toCancel().length || toCancel().length > most"
                  [loading]="change.sending()"
                  (click)="cancel()"
                >
                  Annuler {{ counted(toCancel().length, 'cours', 'cours') }}
                </button>
                @if (toRestore().length) {
                  <button
                    aeButton
                    [disabled]="change.sending()"
                    (click)="restore()"
                  >
                    Rétablir
                    {{ counted(toRestore().length, 'cours', 'cours') }}
                  </button>
                }
              </div>
            } @else {
              <ae-empty-state icon="check-circle" heading="Aucun cours">
                Aucun cours à venir ne correspond à ces choix.
              </ae-empty-state>
            }
          </section>
        </div>
      } @else if (!problem()) {
        <ae-skeleton-rows [rows]="8" />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Several {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  protected readonly change = injectChange();
  protected readonly counted = counted;
  protected readonly fullDay = fullDay;
  protected readonly most = MOST;
  protected readonly path = [
    { label: 'Aujourd’hui', link: '/emploi-du-temps/aujourd-hui' },
    { label: 'Annuler plusieurs cours' },
  ];

  readonly jour = input<string>();
  protected readonly day = computed(
    () => readDay(this.jour()) ?? dayToSettle(momentOf(new Date())),
  );

  /** Null until the first answer */
  protected readonly lessons = signal<Lesson[] | null>(null);
  private readonly choices = signal<Choices | null>(null);
  protected readonly problem = signal('');
  protected readonly left = signal('');
  protected readonly isUrgent = signal(false);

  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly groupIds = signal<string[]>([]);
  protected readonly teacherIds = signal<string[]>([]);
  protected readonly leftOutIds = signal<string[]>([]);

  protected readonly groups = computed(
    () => this.choices()?.groups.map(({ id, name }) => ({ id, name })) ?? [],
  );
  protected readonly teachers = computed(
    () =>
      this.choices()?.teachers.map((one) => ({
        id: one.id,
        name: listedName(one),
      })) ?? [],
  );

  /** What has begun, or was called, can no longer change here */
  protected readonly found = computed(() => {
    const [from, to] = [readTime(this.from()), readTime(this.to())];
    const [groupIds, teacherIds] = [this.groupIds(), this.teacherIds()];
    return (this.lessons() ?? []).filter(
      (one) =>
        !one.hasBegun &&
        !one.isCalled &&
        (from === null || one.endMinute > from) &&
        (to === null || one.startMinute < to) &&
        (!groupIds.length ||
          one.groups.some(({ id }) => groupIds.includes(id))) &&
        (!teacherIds.length ||
          one.teachers.some(({ id }) => teacherIds.includes(id))),
    );
  });
  protected readonly foundText = computed(() =>
    counted(this.found().length, 'cours à venir', 'cours à venir'),
  );
  protected readonly chosen = computed(() =>
    this.found().filter(({ id }) => !this.leftOutIds().includes(id)),
  );
  protected readonly toCancel = computed(() =>
    this.chosen().filter(({ isCancelled }) => !isCancelled),
  );
  protected readonly toRestore = computed(() =>
    this.chosen().filter(({ isCancelled }) => isCancelled),
  );
  private pending = Subscription.EMPTY;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.pending.unsubscribe());
    effect(() => {
      this.day();
      untracked(() => {
        this.lessons.set(null);
        this.left.set('');
        this.load();
      });
    });
  }

  protected load() {
    const day = this.day();
    this.pending.unsubscribe();
    this.problem.set('');
    this.change.problem.set('');
    this.pending = forkJoin({
      day: this.api.call('days.lessons', { params: { day } }),
      choices: this.api.call('schedules.choices', { query: { day } }),
    }).subscribe({
      next: ({ day: { lessons }, choices }) => {
        this.lessons.set(lessons);
        this.choices.set(choices);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected nameLesson = (one: Lesson) =>
    `${writeMinute(one.startMinute)}, ${titleOf(one)}`;

  protected describe = (one: Lesson) =>
    [one.isCancelled ? 'Annulé' : '', listed(one.teachers.map(nameOf))]
      .filter(Boolean)
      .join('. ') || 'Sans professeur';

  protected toggle(id: string, isIn: boolean) {
    this.leftOutIds.update((ids) => [
      ...ids.filter((one) => one !== id),
      ...(isIn ? [] : [id]),
    ]);
  }

  protected chooseAll(isIn: boolean) {
    this.leftOutIds.set(isIn ? [] : this.found().map(({ id }) => id));
  }

  protected cancel() {
    const lessons = this.toCancel();
    this.send('day_changes.cancel_all', lessons, 'annulé', 'annulés');
  }

  protected restore() {
    const lessons = this.toRestore();
    this.send('day_changes.restore_all', lessons, 'rétabli', 'rétablis');
  }

  private send(
    name: 'day_changes.cancel_all' | 'day_changes.restore_all',
    lessons: Lesson[],
    one: string,
    many: string,
  ) {
    const body = {
      isUrgent: this.isUrgent(),
      lessons: lessons.map(({ id, version }) => ({ id, version })),
    };
    this.change.send(this.api.call(name, { body }), ({ keptCancelled }) => {
      const isRestored = name === 'day_changes.restore_all';
      const count = lessons.length - (isRestored ? keptCancelled.length : 0);
      this.toaster.show(counted(count, `cours ${one}`, `cours ${many}`) + '.', {
        tone: 'success',
      });
      this.left.set(
        keptCancelled.length
          ? `${counted(keptCancelled.length, 'cours', 'cours')} : le professeur, la salle ou les élèves sont pris à cette heure.`
          : '',
      );
      this.load();
    });
  }
}
