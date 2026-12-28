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
import { Router } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeCell,
  AeDataTable,
  AeEmptyState,
  AeIconButton,
  AeLine,
  AeLines,
  AeLineText,
  AeSkeletonRows,
  isWideScreen,
  TableColumn,
} from '@gadia/aether-ui';
import { AeAttendanceChip } from '@gadia/aether-ui/attendance';
import { Subscription } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { formatSpan } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';
import { listedName } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import {
  addDays,
  dayName,
  fullDay,
  mondayOf,
  momentOf,
  readDay,
} from '../timetable/schedule';
import { classOf, spanOf, weekOf } from './absence-texts';

type Week = Response<'attendance.classes'>;

const WEEK = 7;

/**
 * Absences and late arrivals of a class during a week, for its head teachers. They never see why.
 */
@Component({
  selector: 'gadia-class-week',
  imports: [
    AeActions,
    AeAttendanceChip,
    AeBanner,
    AeButton,
    AeCell,
    AeDataTable,
    AeEmptyState,
    AeIconButton,
    AeLine,
    AeLines,
    AeLineText,
    AeSkeletonRows,
    PageLayout,
  ],
  template: `
    <gadia-page-layout>
      <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div class="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
          <h1 class="ae-pagehead__title">Absences de ma classe</h1>
          <p class="ae-ui ae-muted">{{ title() }}</p>
        </div>
        <div class="flex items-center gap-2">
          <button
            aeIconButton
            outlined
            icon="caret-left"
            label="Semaine précédente"
            (click)="move(-1)"
          ></button>
          <button aeButton [disabled]="isThisWeek()" (click)="goTo(null)">
            Cette semaine
          </button>
          <button
            aeIconButton
            outlined
            icon="caret-right"
            label="Semaine suivante"
            [disabled]="isThisWeek()"
            (click)="move(1)"
          ></button>
        </div>
      </div>
      @if (problem()) {
        <ae-banner tone="danger">
          {{ problem() }}
          <button aeActions aeButton size="sm" (click)="load()">
            Réessayer
          </button>
        </ae-banner>
      }
      @if (table(); as known) {
        @if (!known.rows.length) {
          <div class="ae-card">
            <ae-empty-state
              icon="calendar-blank"
              heading="Rien de noté cette semaine"
            >
              Les appels déjà reçus ne montrent ni absence ni retard.
            </ae-empty-state>
          </div>
        } @else if (isWide()) {
          <ae-data-table
            label="Absences de la semaine"
            [columns]="columns()"
            [rows]="known.rows"
          >
            <ng-template aeCell="name" let-row>
              <strong>{{ listedName(row.pupil) }}</strong>
              @if (hasClasses()) {
                <span class="ae-small ae-muted block">{{
                  classOf(row.pupil)
                }}</span>
              }
            </ng-template>
            @for (day of known.days; track day; let index = $index) {
              <ng-template [aeCell]="day" let-row>
                <span class="flex flex-col items-start gap-2">
                  @for (one of row.days[index].absences; track one.id) {
                    <span class="flex flex-col gap-0.5">
                      <ae-attendance-chip
                        [kind]="one.isJustified ? 'justified' : 'absence'"
                      />
                      <span class="ae-small ae-muted">{{ spanOf(one) }}</span>
                    </span>
                  }
                  @for (one of row.days[index].lates; track one.lesson.id) {
                    <ae-attendance-chip
                      kind="late"
                      [duration]="counted(one.minutes, 'minute')"
                    />
                  }
                </span>
              </ng-template>
            }
          </ae-data-table>
        } @else {
          <ul aeLines aria-label="Absences de la semaine">
            @for (row of known.rows; track row.id) {
              <li aeLine>
                <div aeLineText>
                  <p class="ae-body ae-strong">{{ listedName(row.pupil) }}</p>
                  @for (cell of row.days; track cell.day) {
                    @for (one of cell.absences; track one.id) {
                      <p class="ae-small flex flex-wrap items-center gap-2">
                        {{ dayName(cell.day) }}, {{ spanOf(one).toLowerCase() }}
                        <ae-attendance-chip
                          [kind]="one.isJustified ? 'justified' : 'absence'"
                        />
                      </p>
                    }
                    @for (one of cell.lates; track one.lesson.id) {
                      <p class="ae-small flex flex-wrap items-center gap-2">
                        {{ dayName(cell.day) }}, {{ one.lesson.subject.name }}
                        <ae-attendance-chip
                          kind="late"
                          [duration]="counted(one.minutes, 'minute')"
                        />
                      </p>
                    }
                  }
                </div>
              </li>
            }
          </ul>
        }
        <p class="ae-ui ae-muted">
          Cette liste vient des appels déjà faits. Les motifs sont vus seulement
          par la vie scolaire et la direction.
        </p>
      } @else if (!problem()) {
        <ae-skeleton-rows [rows]="5" />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClassWeek {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  protected readonly isWide = isWideScreen();
  protected readonly listedName = listedName;
  protected readonly classOf = classOf;
  protected readonly counted = counted;
  protected readonly dayName = dayName;

  readonly jour = input<string>();

  private readonly now = momentOf(new Date());
  private readonly thisMonday = mondayOf(this.now.day);
  protected readonly monday = computed(() =>
    mondayOf(readDay(this.jour()) ?? this.now.day),
  );
  protected readonly isThisWeek = computed(
    () => this.monday() === this.thisMonday,
  );
  private readonly week = signal<Week | null>(null);
  protected readonly problem = signal('');
  protected readonly table = computed(() => {
    const week = this.week();
    return week && weekOf(week);
  });

  /** Some teachers are the head teacher of several classes */
  private readonly classes = computed(() => [
    ...new Set((this.table()?.rows ?? []).map(({ pupil }) => classOf(pupil))),
  ]);
  protected readonly hasClasses = computed(() => this.classes().length > 1);
  protected readonly title = computed(() => {
    const span = `semaine ${formatSpan(this.monday(), addDays(this.monday(), 4))}`;
    const text = [listed(this.classes()), span].filter(Boolean).join(', ');
    return text[0].toUpperCase() + text.slice(1);
  });
  protected readonly columns = computed<TableColumn[]>(() => [
    { key: 'name', label: 'Élève', pinned: true },
    ...(this.table()?.days ?? []).map((day) => ({
      key: day,
      label: fullDay(day),
    })),
  ]);

  private pending = Subscription.EMPTY;

  constructor() {
    effect((onCleanup) => {
      this.monday();
      untracked(() => {
        this.week.set(null);
        this.load();
      });
      onCleanup(() => this.pending.unsubscribe());
    });
  }

  protected load() {
    this.problem.set('');
    this.pending = this.api
      .call('attendance.classes', { params: { day: this.monday() } })
      .subscribe({
        next: (week) => this.week.set(week),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected goTo(day: string | null) {
    void this.router.navigate([], {
      queryParams: { jour: day === this.thisMonday ? null : day },
    });
  }

  protected move(count: -1 | 1) {
    this.goTo(addDays(this.monday(), count * WEEK));
  }

  protected spanOf(absence: Week['absences'][number]) {
    return spanOf({ ...absence, handling: null }, this.now);
  }
}
