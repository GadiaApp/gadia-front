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
  AeBreadcrumbs,
  AeButton,
  AeSkeletonRows,
} from '@gadia/aether-ui';
import { map, Observable } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { today } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';

import { OwnerKind, readDay } from './schedule';
import { TimetableView } from './timetable-view';

const GONE = 'Cet emploi du temps n’existe pas, ou plus.';

/**
 * The lessons of a class, a teacher, a room or a pupil, for those who work at the school.
 */
@Component({
  selector: 'gadia-one-timetable',
  imports: [
    AeActions,
    AeBanner,
    AeBreadcrumbs,
    AeButton,
    AeSkeletonRows,
    PageLayout,
    TimetableView,
  ],
  template: `
    <gadia-page-layout>
      @if (path(); as items) {
        <ae-breadcrumbs [items]="items" />
      }
      @if (owner(); as known) {
        <gadia-timetable-view
          [owner]="known"
          [heading]="known.name"
          [day]="day()"
          (dayChange)="goTo($event)"
        />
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
export class OneTimetable {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly abilities = inject(Abilities);

  readonly id = input.required<string>();
  readonly kind = input.required<OwnerKind>();
  readonly jour = input<string>();

  protected readonly day = computed(() => readDay(this.jour()) ?? today());
  private readonly name = signal<string | null>(null);
  protected readonly problem = signal('');
  protected readonly owner = computed(() => {
    const [kind, id, name] = [this.kind(), this.id(), this.name()];
    return name === null ? null : { kind, id, name };
  });
  protected readonly path = computed(() => {
    const label = this.name() ?? 'Emploi du temps';
    if (this.kind() !== 'pupil')
      return [
        { label: 'Vue d’ensemble', link: '/emploi-du-temps/ensemble' },
        { label },
      ];
    return this.abilities.can('family_account.manage')
      ? [
          { label: 'Personnes', link: '/personnes' },
          { label, link: `/personnes/${this.id()}` },
          { label: 'Emploi du temps' },
        ]
      : null;
  });

  constructor() {
    effect((onCleanup) => {
      this.id();
      this.kind();
      const pending = untracked(() => {
        this.name.set(null);
        return this.load();
      });
      onCleanup(() => pending.unsubscribe());
    });
  }

  protected load() {
    this.problem.set('');
    return this.findName().subscribe({
      next: (name) =>
        name === undefined ? this.problem.set(GONE) : this.name.set(name),
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected goTo(day: string) {
    void this.router.navigate([], {
      queryParams: { jour: day === today() ? null : day },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private findName(): Observable<string | undefined> {
    const [id, kind] = [this.id(), this.kind()];
    if (kind === 'pupil')
      return this.api
        .call('pupils.show', { params: { id } })
        .pipe(map((pupil) => `${pupil.firstName} ${pupil.lastName}`));
    return this.api
      .call('schedules.choices', { query: { day: this.day() } })
      .pipe(
        map(({ groups, teachers, rooms }) => {
          if (kind === 'teacher') {
            const found = teachers.find((one) => one.id === id);
            return found && `${found.firstName} ${found.lastName}`;
          }
          const named = kind === 'group' ? groups : rooms;
          return named.find((one) => one.id === id)?.name;
        }),
      );
  }
}
