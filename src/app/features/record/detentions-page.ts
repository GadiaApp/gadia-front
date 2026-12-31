import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  AeBadge,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeIconButton,
  AeLine,
  AeLines,
  AeLineText,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';

import { ApiClient, Response } from '@core/api-client';
import { injectChange } from '@shared/change';
import { today } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';
import { listedName, nameOf } from '@shared/person-name';

import { classOf } from '../absences/absence-texts';
import { addDays, fullDay, readDay, writeMinute } from '../timetable/schedule';
import { injectContent } from './content';
import { LoadProblem } from './load-problem';

type Detention = Response<'measures.detentions'>['detentions'][number];

/**
 * Detentions of a day, hour by hour, for those who watch them. They do not read why.
 */
@Component({
  selector: 'gadia-detentions-page',
  imports: [
    AeBadge,
    AeBanner,
    AeButton,
    AeEmptyState,
    AeIconButton,
    AeLine,
    AeLines,
    AeLineText,
    AeSkeletonRows,
    LoadProblem,
    PageLayout,
  ],
  template: `
    <gadia-page-layout>
      <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div class="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
          <h1 class="ae-pagehead__title">Retenues</h1>
          <p class="ae-ui ae-muted">{{ fullDay(day()) }}</p>
        </div>
        <div class="flex items-center gap-2">
          <button
            aeIconButton
            outlined
            icon="caret-left"
            label="Jour précédent"
            (click)="goTo(addDays(day(), -1))"
          ></button>
          <button aeButton [disabled]="isToday()" (click)="goTo(null)">
            Aujourd’hui
          </button>
          <button
            aeIconButton
            outlined
            icon="caret-right"
            label="Jour suivant"
            (click)="goTo(addDays(day(), 1))"
          ></button>
        </div>
      </div>
      <gadia-load-problem [text]="shown.problem()" (retried)="shown.load()" />
      @if (change.problem(); as text) {
        <ae-banner tone="danger">{{ text }}</ae-banner>
      }
      @if (hours(); as list) {
        @for (hour of list; track hour.label) {
          <section
            class="flex flex-col gap-3"
            [attr.aria-label]="'Retenues, ' + hour.label"
          >
            <h2 class="ae-heading">{{ hour.label }}</h2>
            <ul aeLines layout="roomy">
              @for (one of hour.detentions; track one.id) {
                <li aeLine>
                  <div aeLineText>
                    <p class="ae-body ae-strong">
                      {{ listedName(one.pupil) }}
                      <span class="ae-ui ae-muted">{{
                        classOf(one.pupil)
                      }}</span>
                    </p>
                    <p class="ae-small ae-muted">{{ placeOf(one) }}</p>
                    @if (one.task) {
                      <p class="ae-small whitespace-pre-line break-words">
                        À faire : {{ one.task }}
                      </p>
                    }
                    @if (one.state !== 'given') {
                      <span class="flex">
                        <ae-badge
                          [tone]="one.state === 'done' ? 'success' : 'danger'"
                          >{{
                            one.state === 'done' ? 'Venu' : 'Pas venu'
                          }}</ae-badge
                        >
                      </span>
                    }
                  </div>
                  @if (hasCome()) {
                    <div
                      role="group"
                      class="flex flex-wrap gap-2"
                      [attr.aria-label]="nameOf(one.pupil)"
                    >
                      @if (one.state !== 'done') {
                        <button
                          aeButton
                          [disabled]="change.sending()"
                          (click)="conclude(one, 'done')"
                        >
                          Venu
                        </button>
                      }
                      @if (one.state !== 'missed') {
                        <button
                          aeButton
                          [disabled]="change.sending()"
                          (click)="conclude(one, 'missed')"
                        >
                          Pas venu
                        </button>
                      }
                    </div>
                  }
                </li>
              }
            </ul>
          </section>
        } @empty {
          <div class="ae-card">
            <ae-empty-state
              icon="calendar-blank"
              heading="Aucune retenue ce jour-là"
            />
          </div>
        }
      } @else if (!shown.problem()) {
        <ae-skeleton-rows [rows]="4" />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DetentionsPage {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly toaster = inject(AeToaster);
  protected readonly change = injectChange();
  protected readonly fullDay = fullDay;
  protected readonly addDays = addDays;
  protected readonly nameOf = nameOf;
  protected readonly listedName = listedName;
  protected readonly classOf = classOf;

  /** "2027-03-04", in the address */
  readonly jour = input<string>();
  protected readonly day = computed(() => readDay(this.jour()) ?? today());
  protected readonly isToday = computed(() => this.day() === today());

  /** Nobody can have come to a detention of another day to come */
  protected readonly hasCome = computed(() => this.day() <= today());
  protected readonly shown = injectContent(() =>
    this.api.call('measures.detentions', { params: { day: this.day() } }),
  );

  /** The detentions that begin and end together */
  protected readonly hours = computed(() => {
    const known = this.shown.content();
    if (!known) return null;
    const hours = new Map<string, Detention[]>();
    for (const one of known.detentions) {
      const label = `De ${writeMinute(one.startMinute!)} à ${writeMinute(one.endMinute!)}`;
      hours.set(label, [...(hours.get(label) ?? []), one]);
    }
    return [...hours].map(([label, detentions]) => ({ label, detentions }));
  });

  constructor() {
    effect(() => {
      this.day();
      untracked(() => this.shown.restart());
    });
  }

  protected placeOf({ room, supervisor }: Detention) {
    const who = supervisor
      ? `surveillée par ${nameOf(supervisor)}`
      : 'surveillée par la vie scolaire';
    return `${room ? room.name : 'Salle pas encore choisie'}, ${who}`;
  }

  protected goTo(day: string | null) {
    void this.router.navigate([], {
      queryParams: { jour: day === today() ? null : day },
    });
  }

  protected conclude(
    { id, version, pupil }: Detention,
    outcome: 'done' | 'missed',
  ) {
    const sent = { params: { id }, body: { version, outcome } };
    this.change.send(this.api.call('measures.conclude', sent), () => {
      const state = outcome === 'done' ? 'est venu' : 'n’est pas venu';
      this.toaster.show(`Noté : ${nameOf(pupil)} ${state}.`, {
        tone: 'success',
      });
      this.shown.load();
    });
  }
}
