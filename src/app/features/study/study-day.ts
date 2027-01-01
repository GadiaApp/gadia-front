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
import { Router, RouterLink } from '@angular/router';
import {
  AeActions,
  AeBadge,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeIconButton,
  AeLine,
  AeLines,
  AeLineText,
  AeSkeletonRows,
} from '@gadia/aether-ui';
import { Subscription } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { PageLayout } from '@shared/page-layout';
import { counted } from '@shared/texts';

import {
  addDays,
  fullDay,
  momentOf,
  readDay,
  weekdayOf,
  writeMinute,
} from '../timetable/schedule';
import { Place, PLACES } from './study-list';

type StudyDay = Response<'study.day'>;
type Slot = StudyDay['slots'][number];

const SUNDAY = 7;
const BOTH: Place[] = ['study', 'library'];

/**
 * The hours of a day, with the pupils who have no lesson and cannot go out
 */
@Component({
  selector: 'gadia-study-day',
  imports: [
    AeActions,
    AeBadge,
    AeBanner,
    AeButton,
    AeEmptyState,
    AeIconButton,
    AeLine,
    AeLines,
    AeLineText,
    AeSkeletonRows,
    PageLayout,
    RouterLink,
  ],
  template: `
    <gadia-page-layout>
      <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div class="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
          <h1 class="ae-pagehead__title">Permanence et CDI</h1>
          <p class="ae-ui ae-muted">{{ fullDay(day()) }}</p>
        </div>
        @if (canMove) {
          <div class="flex items-center gap-2">
            <button
              aeIconButton
              outlined
              icon="caret-left"
              label="Jour précédent"
              (click)="move(-1)"
            ></button>
            <button aeButton [disabled]="isToday()" (click)="goTo(null)">
              Aujourd’hui
            </button>
            <button
              aeIconButton
              outlined
              icon="caret-right"
              label="Jour suivant"
              [disabled]="isToday()"
              (click)="move(1)"
            ></button>
          </div>
        }
      </div>
      @if (problem(); as text) {
        <ae-banner tone="danger">
          {{ text }}
          <button aeActions aeButton size="sm" (click)="load()">
            Réessayer
          </button>
        </ae-banner>
      }
      @if (known(); as shown) {
        @if (shown.slots.length) {
          <ul aeLines layout="roomy" aria-label="Heures du jour">
            @for (slot of shown.slots; track slot.startMinute) {
              <li aeLine>
                <div aeLineText>
                  <p class="ae-body ae-strong">
                    {{ hoursOf(slot) }}
                  </p>
                  <p class="ae-small ae-muted">{{ expectedIn(slot) }}</p>
                  @if (slot.calls.length) {
                    <span class="flex flex-wrap gap-2">
                      @for (call of slot.calls; track call.place) {
                        <ae-badge [tone]="call.absent ? 'warning' : 'success'">
                          {{ resultOf(call) }}
                        </ae-badge>
                      }
                    </span>
                  }
                </div>
                <div
                  role="group"
                  class="flex flex-wrap gap-2"
                  [attr.aria-label]="hoursOf(slot)"
                >
                  @for (place of places; track place) {
                    @if (isOpen(slot)) {
                      <a
                        aeButton
                        size="sm"
                        [variant]="
                          isNow(slot) && place === 'study'
                            ? 'primary'
                            : 'secondary'
                        "
                        [routerLink]="[
                          '/permanence',
                          day(),
                          slot.startMinute,
                          slot.endMinute,
                          place === 'study' ? 'salle' : 'cdi',
                        ]"
                        >{{ names[place] }}</a
                      >
                    }
                  }
                </div>
              </li>
            }
          </ul>
        } @else {
          <div class="ae-card">
            <ae-empty-state
              icon="calendar-blank"
              heading="Aucune heure de cours"
            >
              L’établissement n’a pas d’horaires pour ce jour.
            </ae-empty-state>
          </div>
        }
      } @else if (!problem()) {
        <ae-skeleton-rows [rows]="6" />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StudyDayPage {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  protected readonly fullDay = fullDay;
  protected readonly names = PLACES;
  protected readonly places = BOTH;

  readonly jour = input<string>();

  /** The past belongs to those who correct the roll calls */
  protected readonly canMove = inject(Abilities).can('attendance.correct');

  private readonly now = signal(momentOf(new Date()));
  protected readonly day = computed(
    () => (this.canMove && readDay(this.jour())) || this.now().day,
  );
  protected readonly isToday = computed(() => this.day() >= this.now().day);
  protected readonly known = signal<StudyDay | null>(null);
  protected readonly problem = signal('');
  private pending = Subscription.EMPTY;

  constructor() {
    effect((onCleanup) => {
      this.day();
      untracked(() => {
        this.known.set(null);
        this.load();
      });
      onCleanup(() => this.pending.unsubscribe());
    });
  }

  protected load() {
    this.problem.set('');
    this.pending.unsubscribe();
    this.pending = this.api
      .call('study.day', { params: { day: this.day() } })
      .subscribe({
        next: (known) => this.known.set(known),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected goTo(day: string | null) {
    void this.router.navigate([], {
      queryParams: { jour: day === this.now().day ? null : day },
    });
  }

  protected move(count: 1 | -1) {
    const next = addDays(this.day(), count);
    this.goTo(weekdayOf(next) === SUNDAY ? addDays(next, count) : next);
  }

  protected hoursOf({ startMinute, endMinute }: Slot) {
    return `De ${writeMinute(startMinute)} à ${writeMinute(endMinute)}`;
  }

  protected expectedIn({ expected }: Slot) {
    return expected
      ? counted(expected, 'élève attendu', 'élèves attendus')
      : 'Personne n’est attendu';
  }

  protected resultOf({ place, present, absent }: Slot['calls'][number]) {
    const missing = absent ? `, ${counted(absent, 'absent')}` : '';
    return `${PLACES[place]} : ${counted(present, 'présent')}${missing}`;
  }

  /** The list of an hour opens when it begins, like a roll call */
  protected isOpen({ startMinute }: Slot) {
    return !this.isToday() || startMinute <= this.known()!.minute;
  }

  protected isNow({ startMinute, endMinute }: Slot) {
    const { minute } = this.known()!;
    return this.isToday() && startMinute <= minute && minute < endMinute;
  }
}
