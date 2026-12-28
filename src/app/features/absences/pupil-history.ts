import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import {
  AeActions,
  AeBadge,
  AeBanner,
  AeBreadcrumbs,
  AeButton,
  AeEmptyState,
  AeLine,
  AeLines,
  AeLineText,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import {
  AeAbsenceFileChip,
  AeAttendanceChip,
} from '@gadia/aether-ui/attendance';
import { forkJoin, Subscription } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { formatDay } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';
import { nameOf } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import { fullDay, momentOf, writeMinute } from '../timetable/schedule';
import {
  classOf,
  History,
  isToHandle,
  Reason,
  spanOf,
  stateOf,
} from './absence-texts';
import { FamilyMessages } from './family-messages';
import { HandleDrawer, ToHandle } from './handle-drawer';

type PastAbsence = History['absences'][number];

/**
 * Absences and late arrivals of a pupil since the start of the year, the last ones first.
 */
@Component({
  selector: 'gadia-pupil-history',
  imports: [
    AeAbsenceFileChip,
    AeActions,
    AeAttendanceChip,
    AeBadge,
    AeBanner,
    AeBreadcrumbs,
    AeButton,
    AeEmptyState,
    AeLine,
    AeLines,
    AeLineText,
    AeSkeletonRows,
    FamilyMessages,
    HandleDrawer,
    PageLayout,
  ],
  template: `
    <gadia-page-layout>
      <div class="flex flex-col gap-1.5">
        <ae-breadcrumbs [items]="path()" />
        <h1 class="ae-pagehead__title">
          {{ history() ? nameOf(history()!.pupil) : 'Absences d’un élève' }}
        </h1>
        <p class="ae-ui ae-muted min-h-[1lh]">{{ summary() }}</p>
      </div>
      @if (problem()) {
        <ae-banner tone="danger">
          {{ problem() }}
          <button aeActions aeButton size="sm" (click)="load()">
            Réessayer
          </button>
        </ae-banner>
      }
      @if (history(); as known) {
        @if (!known.absences.length && !known.lates.length) {
          <div class="ae-card">
            <ae-empty-state
              icon="check-circle"
              heading="Aucune absence, aucun retard"
            >
              Depuis le {{ formatDay(known.from) }}, dans les appels reçus.
            </ae-empty-state>
          </div>
        }
        @if (absences().length) {
          <section class="flex flex-col gap-3" aria-labelledby="absences">
            <h2 id="absences" class="ae-heading">Absences</h2>
            <ul aeLines layout="roomy">
              @for (one of absences(); track one.id) {
                <li aeLine>
                  <div aeLineText>
                    <p class="ae-body ae-strong">
                      {{ fullDay(one.date) }}, {{ spanOf(one).toLowerCase() }}
                    </p>
                    @if (one.missed.length) {
                      <p class="ae-small ae-muted">{{ missedOf(one) }}</p>
                    }
                    @if (reasonOf(one); as reason) {
                      <p class="ae-small">Motif : {{ reason }}</p>
                    }
                    @if (one.handling.familyMessage; as message) {
                      <p class="ae-small whitespace-pre-line break-words">
                        Dit à la famille : « {{ message }} »
                      </p>
                    }
                    @if (one.handling.comment; as comment) {
                      <p class="ae-small whitespace-pre-line break-words">
                        {{ comment }}
                      </p>
                    }
                    <span class="flex flex-wrap items-center gap-2">
                      @if (one.isVoided) {
                        <ae-badge>Annulée : l’élève était là</ae-badge>
                      } @else {
                        <ae-absence-file-chip [state]="stateOf(one.handling)" />
                        @if (one.handling.isToReview) {
                          <ae-badge tone="warning">À revoir</ae-badge>
                        }
                      }
                    </span>
                  </div>
                  @if (!one.isVoided) {
                    <button aeButton (click)="open(one)">
                      {{ isToHandle(one) ? 'Traiter' : 'Modifier' }}
                      <span class="ae-sr"
                        >l’absence du {{ fullDay(one.date).toLowerCase() }},
                        {{ writeMinute(one.startMinute) }}</span
                      >
                    </button>
                  }
                </li>
              }
            </ul>
          </section>
        }
        @if (known.statements.length) {
          <section class="flex flex-col gap-3" aria-labelledby="messages">
            <h2 id="messages" class="ae-heading">Messages de la famille</h2>
            <gadia-family-messages withPeriod [messages]="known.statements" />
          </section>
        }
        @if (lates().length) {
          <section class="flex flex-col gap-3" aria-labelledby="lates">
            <h2 id="lates" class="ae-heading">Retards</h2>
            <ul aeLines>
              @for (one of lates(); track one.lesson.id) {
                <li aeLine>
                  <div aeLineText>
                    <p class="ae-body ae-strong">
                      {{ fullDay(one.lesson.date) }}
                    </p>
                    <p class="ae-small ae-muted">
                      {{ one.lesson.subject.name }} à
                      {{ writeMinute(one.lesson.startMinute) }}
                    </p>
                  </div>
                  <ae-attendance-chip
                    kind="late"
                    [duration]="counted(one.minutes, 'minute')"
                  />
                </li>
              }
            </ul>
          </section>
        }
      } @else if (!problem()) {
        <ae-skeleton-rows [rows]="5" />
      }
      @if (handled(); as list) {
        <gadia-handle-drawer
          [absences]="list"
          [withHistory]="false"
          (done)="finish($event)"
          (closed)="handled.set(null)"
        />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PupilHistory {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  protected readonly nameOf = nameOf;
  protected readonly fullDay = fullDay;
  protected readonly formatDay = formatDay;
  protected readonly counted = counted;
  protected readonly stateOf = stateOf;
  protected readonly isToHandle = isToHandle;
  protected readonly writeMinute = writeMinute;

  readonly id = input.required<string>();

  protected readonly history = signal<History | null>(null);
  private readonly reasons = signal<Reason[]>([]);
  protected readonly problem = signal('');
  protected readonly handled = signal<ToHandle[] | null>(null);

  protected readonly path = computed(() => {
    const history = this.history();
    return [
      { label: 'Absences et retards', routerLink: '/absences' },
      { label: history ? nameOf(history.pupil) : 'Élève' },
    ];
  });
  protected readonly absences = computed(() =>
    [...(this.history()?.absences ?? [])].sort(
      (one, other) =>
        other.date.localeCompare(one.date) ||
        other.startMinute - one.startMinute,
    ),
  );
  protected readonly lates = computed(() =>
    [...(this.history()?.lates ?? [])].sort(
      ({ lesson: one }, { lesson: other }) =>
        other.date.localeCompare(one.date) ||
        other.startMinute - one.startMinute,
    ),
  );
  protected readonly summary = computed(() => {
    const history = this.history();
    if (!history) return '';
    const real = history.absences.filter(({ isVoided }) => !isVoided);
    const waiting = real.filter(isToHandle).length;
    return [
      classOf(history.pupil),
      counted(real.length, 'absence') +
        (waiting ? ` dont ${waiting} à traiter` : ''),
      counted(history.lates.length, 'retard'),
    ].join(', ');
  });

  private pending = Subscription.EMPTY;

  constructor() {
    effect((onCleanup) => {
      this.id();
      untracked(() => {
        this.history.set(null);
        this.load();
      });
      onCleanup(() => this.pending.unsubscribe());
    });
  }

  protected load() {
    this.problem.set('');
    this.pending.unsubscribe();
    this.pending = forkJoin({
      history: this.api.call('attendance.pupil', { params: { id: this.id() } }),
      known: this.api.call('absence_reasons.index'),
    }).subscribe({
      next: ({ history, known }) => {
        this.history.set(history);
        this.reasons.set(known.reasons);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected open(absence: PastAbsence) {
    this.handled.set([{ ...absence, pupil: this.history()!.pupil }]);
  }

  protected finish(text: string) {
    this.handled.set(null);
    this.toaster.show(text, { tone: 'success' });
    this.load();
  }

  protected spanOf(absence: PastAbsence) {
    return spanOf(absence, momentOf(new Date()));
  }

  protected missedOf({ missed }: PastAbsence) {
    return `Cours manqués : ${listed(missed.map(({ subject }) => subject.name))}`;
  }

  protected reasonOf({ handling }: PastAbsence) {
    return this.reasons().find(({ id }) => id === handling.reasonId)?.name;
  }
}
