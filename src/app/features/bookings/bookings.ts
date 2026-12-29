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
import { Router } from '@angular/router';
import {
  AeActions,
  AeBadge,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeIconButton,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import { Subscription } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { formatSpan } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';
import { nameOf } from '@shared/person-name';

import { addDays, mondayOf, momentOf, readDay } from '../timetable/schedule';
import { AskDrawer } from './ask-drawer';
import {
  Booking,
  sortBookings,
  stateOf,
  thingOf,
  whenOf,
} from './booking-texts';

type Known = Response<'bookings.index'>;

/**
 * The rooms and the equipment that somebody asked for, week by week. A teacher asks, and those who
 * change the lessons of the whole school decide.
 */
@Component({
  selector: 'gadia-bookings',
  imports: [
    AeActions,
    AeBadge,
    AeBanner,
    AeButton,
    AeEmptyState,
    AeIconButton,
    AeSkeletonRows,
    AskDrawer,
    PageLayout,
  ],
  template: `
    <gadia-page-layout compact>
      <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div class="flex flex-col gap-0.5">
          <h1 class="ae-pagehead__title">Réservations</h1>
          <p class="ae-ui ae-muted">{{ week() }}</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            aeIconButton
            outlined
            icon="caret-left"
            label="Semaine précédente"
            (click)="goTo(-7)"
          ></button>
          <button
            aeIconButton
            outlined
            icon="caret-right"
            label="Semaine suivante"
            (click)="goTo(7)"
          ></button>
          <button
            aeButton
            variant="primary"
            icon="plus"
            (click)="isAsking.set(true)"
          >
            {{ known()?.canClose ? 'Réserver' : 'Demander' }}
          </button>
        </div>
      </div>
      @if (problem() || change.problem(); as text) {
        <ae-banner tone="danger">
          {{ text }}
          <button aeActions aeButton size="sm" (click)="load()">
            Lire à nouveau
          </button>
        </ae-banner>
      }
      @if (known()) {
        @for (group of groups(); track group.label) {
          <section class="ae-card flex flex-col gap-3">
            <h2 class="ae-subheading">{{ group.label }}</h2>
            <ul class="flex flex-col">
              @for (one of group.bookings; track one.id) {
                <li
                  class="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border py-2.5 first:border-t-0"
                >
                  <span class="flex min-w-0 flex-1 basis-60 flex-col">
                    <strong class="ae-ui">{{ thingOf(one) }}</strong>
                    <span class="ae-ui">{{ whenOf(one) }}</span>
                    <span class="ae-small ae-muted"
                      >{{ one.title }}, {{ nameOf(one.author) }}</span
                    >
                  </span>
                  <ae-badge
                    [tone]="stateOf(one).tone"
                    [icon]="stateOf(one).icon"
                  >
                    {{ stateOf(one).label }}
                  </ae-badge>
                  @if (one.canDecide) {
                    <button
                      aeButton
                      size="sm"
                      variant="primary"
                      [attr.aria-label]="'Accepter : ' + nameBooking(one)"
                      [disabled]="change.sending()"
                      (click)="decide(one, true)"
                    >
                      Accepter
                    </button>
                    <button
                      aeButton
                      size="sm"
                      [attr.aria-label]="'Refuser : ' + nameBooking(one)"
                      [disabled]="change.sending()"
                      (click)="decide(one, false)"
                    >
                      Refuser
                    </button>
                  } @else if (one.canRemove) {
                    <button
                      aeButton
                      size="sm"
                      [attr.aria-label]="'Retirer : ' + nameBooking(one)"
                      [disabled]="change.sending()"
                      (click)="remove(one)"
                    >
                      Retirer
                    </button>
                  }
                </li>
              }
            </ul>
          </section>
        } @empty {
          <div class="ae-card">
            <ae-empty-state icon="calendar-blank" heading="Rien cette semaine">
              Aucune salle ni aucun matériel n’est réservé.
            </ae-empty-state>
          </div>
        }
      } @else if (!problem()) {
        <ae-skeleton-rows />
      }
    </gadia-page-layout>
    @if (isAsking()) {
      <gadia-ask-drawer
        [today]="today()"
        [decides]="known()?.canClose ?? false"
        (done)="finish($event)"
        (closed)="isAsking.set(false)"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Bookings {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly toaster = inject(AeToaster);
  protected readonly change = injectChange();
  protected readonly nameOf = nameOf;
  protected readonly stateOf = stateOf;
  protected readonly thingOf = thingOf;
  protected readonly whenOf = whenOf;

  /** Any day of the week that is shown */
  readonly semaine = input<string>();

  protected readonly today = computed(() => momentOf(new Date()).day);
  private readonly monday = computed(() =>
    mondayOf(readDay(this.semaine()) ?? this.today()),
  );
  protected readonly week = computed(() => {
    const text = formatSpan(this.monday(), addDays(this.monday(), 6));
    return `Semaine ${text}`;
  });

  /** Null until the first answer about this week */
  protected readonly known = signal<Known | null>(null);
  protected readonly groups = computed(() =>
    sortBookings(this.known()?.bookings ?? []),
  );
  protected readonly problem = signal('');
  protected readonly isAsking = signal(false);
  private pending = Subscription.EMPTY;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.pending.unsubscribe());
    effect(() => {
      this.monday();
      untracked(() => {
        this.known.set(null);
        this.load();
      });
    });
  }

  protected load() {
    const from = this.monday();
    this.pending.unsubscribe();
    this.problem.set('');
    this.change.problem.set('');
    this.pending = this.api
      .call('bookings.index', { query: { from, to: addDays(from, 6) } })
      .subscribe({
        next: (known) => this.known.set(known),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected goTo(count: number) {
    void this.router.navigate([], {
      queryParams: { semaine: addDays(this.monday(), count) },
    });
  }

  protected nameBooking = (one: Booking) =>
    `${thingOf(one)}, ${whenOf(one).toLowerCase()}`;

  protected decide({ id, version }: Booking, isAccepted: boolean) {
    const sent = { params: { id }, body: { version, isAccepted } };
    this.change.send(this.api.call('bookings.decide', sent), () =>
      this.finish(isAccepted ? 'Demande acceptée.' : 'Demande refusée.'),
    );
  }

  protected remove({ id }: Booking) {
    this.change.send(this.api.call('bookings.remove', { params: { id } }), () =>
      this.finish('Réservation retirée.'),
    );
  }

  protected finish(text: string) {
    this.isAsking.set(false);
    this.toaster.show(text, { tone: 'success' });
    this.load();
  }
}
