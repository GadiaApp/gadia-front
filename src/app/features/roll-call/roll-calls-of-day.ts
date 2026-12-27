import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeLine,
  AeLines,
  AeLineText,
  AeSkeletonRows,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { PageLayout } from '@shared/page-layout';

import { momentOf } from '../timetable/schedule';
import {
  describeLesson,
  groupsOf,
  lessonsAround,
  LessonToCall,
  summarize,
} from './roll-call-list';

/**
 * Goes straight to the lesson that the person is giving. Between two lessons, or when they come
 * back from one, it shows those of the day.
 */
@Component({
  selector: 'gadia-roll-calls-of-day',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeEmptyState,
    AeLine,
    AeLines,
    AeLineText,
    AeSkeletonRows,
    PageLayout,
    RouterLink,
  ],
  template: `
    <gadia-page-layout>
      <h1 class="ae-pagehead__title">Appel</h1>
      @if (problem()) {
        <ae-banner tone="danger">
          {{ problem() }}
          <button aeActions aeButton size="sm" (click)="load()">
            Réessayer
          </button>
        </ae-banner>
      }
      @if (around(); as day) {
        @if (day.current; as lesson) {
          <section class="flex flex-col gap-3" aria-labelledby="current">
            <h2 id="current" class="ae-subheading">Maintenant</h2>
            <ul aeLines layout="roomy">
              <li aeLine>
                <div aeLineText>
                  <p class="ae-body ae-strong">{{ groupsOf(lesson) }}</p>
                  <p class="ae-ui ae-muted">{{ describeLesson(lesson) }}</p>
                </div>
                <a
                  aeButton
                  variant="primary"
                  [routerLink]="['/appel', lesson.id]"
                >
                  {{
                    lesson.rollCall?.isFinished
                      ? 'Voir l’appel'
                      : 'Faire l’appel'
                  }}
                </a>
              </li>
            </ul>
          </section>
        } @else {
          <div class="ae-card">
            @if (day.cancelled; as lesson) {
              <ae-empty-state icon="prohibit" heading="Ce cours est annulé">
                {{ groupsOf(lesson) }}, {{ describeLesson(lesson) }}. Vous
                n’avez pas d’appel à faire.
              </ae-empty-state>
            } @else {
              <ae-empty-state
                icon="coffee"
                heading="Vous n’avez pas cours maintenant"
              >
                {{
                  day.next
                    ? 'L’appel s’ouvrira ici au début du prochain cours.'
                    : 'Vous n’avez plus de cours aujourd’hui.'
                }}
              </ae-empty-state>
            }
          </div>
        }
        @if (day.next; as lesson) {
          <section class="flex flex-col gap-3" aria-labelledby="next">
            <h2 id="next" class="ae-subheading">Prochain cours</h2>
            <ul aeLines layout="roomy">
              <li aeLine>
                <div aeLineText>
                  <p class="ae-body ae-strong">{{ groupsOf(lesson) }}</p>
                  <p class="ae-ui ae-muted">{{ describeLesson(lesson) }}</p>
                </div>
              </li>
            </ul>
          </section>
        }
        @for (part of parts(); track part.heading) {
          <section class="flex flex-col gap-3" [attr.aria-label]="part.heading">
            <h2 class="ae-subheading">{{ part.heading }}</h2>
            <ul aeLines layout="roomy">
              @for (lesson of part.lessons; track lesson.id) {
                <li aeLine>
                  <div aeLineText>
                    <p class="ae-body ae-strong">
                      {{ groupsOf(lesson) }}, {{ describeLesson(lesson) }}
                    </p>
                    <p class="ae-small ae-muted">{{ summaryOf(lesson) }}</p>
                  </div>
                  <a aeButton [routerLink]="['/appel', lesson.id]">
                    {{ part.button }}
                    <span class="ae-sr">
                      de {{ groupsOf(lesson) }}, {{ describeLesson(lesson) }}
                    </span>
                  </a>
                </li>
              }
            </ul>
          </section>
        }
      } @else if (!problem()) {
        <ae-skeleton-rows [rows]="5" />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RollCallsOfDay {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly whileShown =
    takeUntilDestroyed<Response<'roll_calls.today'>>();
  protected readonly groupsOf = groupsOf;
  protected readonly describeLesson = describeLesson;

  /** "jour" to stay on this page during a lesson */
  readonly vue = input<string>();

  private readonly today = signal<Response<'roll_calls.today'> | null>(null);
  protected readonly problem = signal('');
  protected readonly around = computed(() => {
    const today = this.today();
    const around = today && lessonsAround(today, momentOf(new Date()));
    return around?.current && this.vue() !== 'jour' ? null : around;
  });
  protected readonly parts = computed(() => {
    const around = this.around();
    return [
      {
        heading: 'Appels à terminer',
        button: 'Faire l’appel',
        lessons: around?.missing ?? [],
      },
      {
        heading: 'Déjà faits aujourd’hui',
        button: 'Voir l’appel',
        lessons: around?.done ?? [],
      },
    ].filter(({ lessons }) => lessons.length > 0);
  });

  constructor() {
    this.load();
    effect(() => {
      const today = this.today();
      if (!today || this.vue() === 'jour') return;
      const { current } = lessonsAround(today, momentOf(new Date()));
      if (current)
        void this.router.navigate(['/appel', current.id], { replaceUrl: true });
    });
  }

  protected load() {
    this.problem.set('');
    this.api
      .call('roll_calls.today')
      .pipe(this.whileShown)
      .subscribe({
        next: (today) => this.today.set(today),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected summaryOf({ rollCall }: LessonToCall) {
    return rollCall?.isFinished
      ? summarize(rollCall)
      : 'La vie scolaire attend cet appel.';
  }
}
