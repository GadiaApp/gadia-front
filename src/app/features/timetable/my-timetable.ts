import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeChildPicker,
  AeEmptyState,
  AeSkeletonRows,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { Session } from '@core/session';
import { today } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';
import { ofName } from '@shared/texts';

import { readDay } from './schedule';
import { TimetableView } from './timetable-view';

type Person = Response<'schedules.mine'>['schedules'][number];

/**
 * The lessons of the person who is signed in, or those of each of their children.
 */
@Component({
  selector: 'gadia-my-timetable',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeChildPicker,
    AeEmptyState,
    AeSkeletonRows,
    PageLayout,
    TimetableView,
  ],
  template: `
    <gadia-page-layout>
      @if (people(); as known) {
        @if (known.length > 1) {
          <ae-child-picker
            label="Choisir un emploi du temps"
            [withAll]="false"
            [children]="choices()"
            [chosen]="shown()?.id ?? null"
            (chosenChange)="choose($event)"
          />
        }
        @if (owner(); as shownOwner) {
          <gadia-timetable-view
            own
            [owner]="shownOwner"
            [heading]="heading()"
            [day]="day()"
            (dayChange)="goTo($event)"
          />
        } @else {
          <h1 class="ae-pagehead__title">Emploi du temps</h1>
          <div class="ae-card">
            <ae-empty-state
              icon="calendar-blank"
              heading="Aucun emploi du temps à afficher"
            >
              Votre compte n’est lié à aucun cours. Si ce n’est pas normal,
              contactez l’établissement.
            </ae-empty-state>
          </div>
        }
      } @else {
        <h1 class="ae-pagehead__title">Emploi du temps</h1>
        @if (problem()) {
          <ae-banner tone="danger">
            {{ problem() }}
            <button aeActions aeButton size="sm" (click)="load()">
              Réessayer
            </button>
          </ae-banner>
        } @else {
          <ae-skeleton-rows [rows]="8" />
        }
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyTimetable {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly session = inject(Session);
  private readonly whileShown =
    takeUntilDestroyed<Response<'schedules.mine'>>();

  /** Day of the address, such as "2027-03-09" */
  readonly jour = input<string>();

  /** Whose timetable, when there are several */
  readonly pour = input<string>();

  /** Null until the first answer */
  protected readonly people = signal<Person[] | null>(null);
  protected readonly problem = signal('');

  protected readonly day = computed(() => readDay(this.jour()) ?? today());
  protected readonly shown = computed(() => {
    const people = this.people() ?? [];
    return people.find(({ id }) => id === this.pour()) ?? people.at(0) ?? null;
  });
  protected readonly owner = computed(() => {
    const person = this.shown();
    if (!person) return null;
    const { kind, id, firstName, lastName } = person;
    return { kind, id, name: `${firstName} ${lastName}` };
  });

  /** The API gives the person first, then their children */
  private readonly isSelf = computed(() => {
    const person = this.shown();
    if (person?.kind === 'teacher') return true;
    const isPupil = this.session.account()?.roles.includes('pupil');
    const pupils = this.people()?.filter(({ kind }) => kind === 'pupil');
    return Boolean(isPupil && person === pupils?.at(0));
  });
  protected readonly heading = computed(() =>
    this.isSelf()
      ? 'Mon emploi du temps'
      : `Emploi du temps ${ofName(this.shown()?.firstName ?? '')}`,
  );
  protected readonly choices = computed(() =>
    (this.people() ?? []).map((person) => ({
      id: person.id,
      name: `${person.firstName} ${person.lastName}`,
      firstName: person.firstName,
      classroom:
        person.kind === 'teacher'
          ? 'Mes cours'
          : (person.className ?? undefined),
    })),
  );

  constructor() {
    this.load();
  }

  protected load() {
    this.problem.set('');
    this.api
      .call('schedules.mine')
      .pipe(this.whileShown)
      .subscribe({
        next: ({ schedules }) => this.people.set(schedules),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected choose(pour: string | null) {
    this.change({ pour });
  }

  protected goTo(day: string) {
    this.change({ jour: day === today() ? null : day });
  }

  private change(queryParams: Record<string, string | null>) {
    void this.router.navigate([], {
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
