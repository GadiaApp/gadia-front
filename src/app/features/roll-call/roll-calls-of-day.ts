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
import { firstValueFrom } from 'rxjs';

import { ApiClient, ApiFailure, isDown, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { KeptLesson, KeptRollCalls } from '@core/kept-roll-calls';
import { RollCallSync } from '@core/roll-call-sync';
import { Session } from '@core/session';
import { formatShortDay } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';

import { momentOf } from '../timetable/schedule';
import {
  describeLesson,
  groupsOf,
  lessonsAround,
  LessonToCall,
  summarize,
} from './roll-call-list';

/** The lesson still opens: its author can look at the list and send it again */
const CORRECTABLE = new Set([
  'E_ATTENDANCE_INVALID',
  'E_SENDING_KNOWN',
  'VALIDATION_ERROR',
]);

const describeRefusal = (code: string) =>
  describeFailure(new ApiFailure('refused', code));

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
      @for (one of refused(); track one.lesson.id) {
        <ae-banner
          tone="danger"
          heading="Appel refusé : {{ one.lesson.title }}, {{
            formatDay(one.lesson.day)
          }}"
        >
          {{ one.reason }}
          @if (one.lesson.content && one.canCorrect) {
            Vos notes sont gardées :
            <a class="ae-link" [routerLink]="['/appel', one.lesson.id]"
              >rouvrez l’appel</a
            >.
          } @else {
            Prévenez la vie scolaire s’il y avait des absents.
          }
          <button aeActions aeButton size="sm" (click)="forget(one.lesson)">
            J’ai compris
          </button>
        </ae-banner>
      }
      @if (waiting().length) {
        <ae-banner tone="info" heading="Enregistré sur cet appareil">
          @for (lesson of waiting(); track lesson.id) {
            <p>{{ lesson.title }}, {{ formatDay(lesson.day) }}</p>
          }
          L’envoi se fera tout seul au retour du réseau.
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
  private readonly session = inject(Session);
  private readonly store = inject(KeptRollCalls);
  protected readonly groupsOf = groupsOf;
  protected readonly formatDay = formatShortDay;
  protected readonly describeLesson = describeLesson;

  /** "jour" to stay on this page during a lesson */
  readonly vue = input<string>();

  private readonly kept = signal<KeptLesson[]>([]);
  protected readonly waiting = computed(() =>
    this.kept().filter(({ waiting }) => waiting.length > 0),
  );
  protected readonly refused = computed(() =>
    this.kept().flatMap((lesson) =>
      lesson.refusal
        ? [
            {
              lesson,
              reason: describeRefusal(lesson.refusal),
              canCorrect: CORRECTABLE.has(lesson.refusal),
            },
          ]
        : [],
    ),
  );
  private readonly today = signal<Response<'roll_calls.today'> | null>(null);
  protected readonly problem = signal('');
  protected readonly around = computed(() => {
    const today = this.today();
    const around = today && lessonsAround(today, momentOf(new Date()));
    if (!around || (around.current && this.vue() !== 'jour')) return null;
    const isHere = ({ id }: LessonToCall) =>
      this.waiting().some((lesson) => lesson.id === id);
    const missing = around.missing.filter((lesson) => !isHere(lesson));
    return { ...around, missing };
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
    inject(RollCallSync)
      .received.pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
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
    void this.read();
  }

  /** What is kept here also tells which lists have not left yet */
  private async read() {
    const login = this.session.account()?.login ?? '';
    this.kept.set(await this.store.lessonsOf(login));
    try {
      this.today.set(await firstValueFrom(this.api.call('roll_calls.today')));
    } catch (error) {
      const failure = error as ApiFailure;
      const day = momentOf(new Date()).day;
      const former = await this.store.dayOf(day);
      if (isDown(failure) && former?.login === login)
        this.today.set(former.today);
      else this.problem.set(describeFailure(failure));
    }
  }

  protected async forget({ login, id }: KeptLesson) {
    await this.store.change(
      login,
      id,
      (one) => one && (one.content ? { ...one, refusal: null } : null),
    );
    this.load();
  }

  protected summaryOf({ rollCall }: LessonToCall) {
    return rollCall?.isFinished
      ? summarize(rollCall)
      : 'La vie scolaire attend cet appel.';
  }
}
