import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeSegmentedControl,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import { AeWeekCalendar, WeekKind } from '@gadia/aether-ui/timetable';
import { forkJoin } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { SchoolYear } from '@core/school-years';
import { injectChange } from '@shared/change';
import { counted } from '@shared/texts';

import { fillLetters, showWeeks, Week } from './year-weeks';

const VIEWS: { value: 'calendar' | 'list'; label: string }[] = [
  { value: 'calendar', label: 'Calendrier' },
  { value: 'list', label: 'Liste' },
];

/**
 * The letter of each week of a year. A school without weeks A and B has nothing to do here.
 */
@Component({
  selector: 'gadia-weeks-form',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeEmptyState,
    AeSegmentedControl,
    AeSkeletonRows,
    AeWeekCalendar,
  ],
  template: `
    @if (problem()) {
      <ae-banner tone="danger">
        {{ problem() }}
        <button aeActions aeButton size="sm" (click)="load()">Réessayer</button>
      </ae-banner>
    } @else if (!origin()) {
      <ae-skeleton-rows [rows]="8" />
    } @else if (!hasLetters()) {
      <div class="ae-card">
        <ae-empty-state
          icon="calendar-dots"
          heading="Toutes les semaines sont pareilles"
        >
          @if (canChange()) {
            Si des cours ont lieu une semaine sur deux, donnez une lettre à
            chaque semaine.
          }
          @if (canChange()) {
            <button aeActions aeButton (click)="alternate()">
              Alterner les semaines A et B
            </button>
          }
        </ae-empty-state>
      </div>
    } @else {
      @if (missing(); as count) {
        <ae-banner tone="warning">
          {{
            counted(
              count,
              'semaine n’avait pas de lettre',
              'semaines n’avaient pas de lettre'
            )
          }}. Gadia en propose une : vérifiez, puis enregistrez.
        </ae-banner>
      }
      <section class="ae-card gap-4" aria-labelledby="weeks">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div class="flex min-w-0 flex-[1_1_20rem] flex-col gap-0.5">
            <h2 id="weeks" class="ae-heading">Semaines A et B</h2>
            <p class="ae-ui ae-muted">
              Gadia alterne en sautant les vacances :
              {{ counted(totals().a, 'semaine') }} A,
              {{ counted(totals().b, 'semaine') }} B.
              @if (canChange()) {
                Touchez une semaine pour la corriger.
              }
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2.5">
            @if (canChange() && hasCorrection()) {
              <button aeButton size="sm" variant="quiet" (click)="alternate()">
                Reprendre l’alternance
              </button>
            }
            <ae-segmented-control
              label="Affichage"
              [options]="views"
              [(value)]="view"
            />
          </div>
        </div>
        <ae-week-calendar
          [weeks]="shown()"
          [view]="view() ?? 'calendar'"
          [inert]="!canChange()"
          (changed)="correct($event.week.id, $event.kind)"
        />
      </section>
      @if (canChange()) {
        <div class="flex flex-col items-start gap-3">
          @if (change.problem()) {
            <ae-banner tone="danger">{{ change.problem() }}</ae-banner>
          }
          <div class="flex flex-wrap gap-2.5">
            <button
              aeButton
              variant="primary"
              [disabled]="!isChanged()"
              [loading]="change.sending()"
              (click)="save()"
            >
              Enregistrer les semaines
            </button>
            @if (isChanged()) {
              <button aeButton variant="quiet" (click)="reset()">
                Annuler les changements
              </button>
            }
          </div>
        </div>
      }
    }
  `,
  host: { class: 'flex flex-col gap-5' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WeeksForm {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  protected readonly change = injectChange();
  protected readonly counted = counted;
  protected readonly views = VIEWS;

  readonly year = input.required<SchoolYear>();

  /** Null until the first answer */
  protected readonly origin = signal<{
    version: number;
    weeks: Week[];
    proposal: Week[];
  } | null>(null);
  protected readonly problem = signal('');
  protected readonly view = signal<'calendar' | 'list' | null>('calendar');

  /** A closure that was taken away leaves a week without a letter */
  protected readonly weeks = linkedSignal(() => {
    const known = this.origin();
    return known ? fillLetters(known.weeks, known.proposal) : [];
  });
  protected readonly shown = computed(() =>
    showWeeks(this.weeks(), this.origin()?.proposal ?? []),
  );
  protected readonly canChange = computed(() => this.year().state !== 'over');
  readonly isChanged = computed(
    () =>
      JSON.stringify(this.weeks()) !==
      JSON.stringify(this.origin()?.weeks ?? []),
  );
  protected readonly hasLetters = computed(() =>
    this.weeks().some(({ kind }) => kind),
  );
  protected readonly hasCorrection = computed(() =>
    this.shown().some(({ corrected }) => corrected),
  );
  protected readonly missing = computed(() => {
    const weeks = this.origin()?.weeks ?? [];
    return weeks.some(({ kind }) => kind)
      ? weeks.filter(({ isOpen, kind }) => isOpen && !kind).length
      : 0;
  });
  protected readonly totals = computed(() => {
    const letters = this.shown().map(({ kind }) => kind);
    const count = (letter: WeekKind) =>
      letters.filter((one) => one === letter).length;
    return { a: count('A'), b: count('B') };
  });

  constructor() {
    effect(() => {
      this.year();
      untracked(() => {
        this.origin.set(null);
        this.load();
      });
    });
  }

  load() {
    const { id } = this.year();
    const params = { id };
    this.problem.set('');
    forkJoin({
      saved: this.api.call('school_hours.weeks', { params }),
      proposal: this.api.call('school_hours.propose_weeks', { params }),
    }).subscribe({
      next: ({ saved, proposal }) => {
        if (id === this.year().id) this.origin.set({ ...saved, proposal });
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected alternate() {
    this.weeks.set(this.origin()!.proposal);
  }

  protected correct(monday: string, letter: WeekKind) {
    const kind = letter === 'A' ? 'a' : 'b';
    this.weeks.update((weeks) =>
      weeks.map((week) => (week.monday === monday ? { ...week, kind } : week)),
    );
  }

  protected reset() {
    this.weeks.set(this.origin()!.weeks);
    this.change.problem.set('');
  }

  protected save() {
    const { id } = this.year();
    const weeks = this.weeks().flatMap(({ monday, kind, isOpen }) =>
      kind && isOpen ? [{ monday, kind }] : [],
    );
    const { version } = this.origin()!;
    this.change.send(
      this.api.call('school_hours.update_weeks', {
        params: { id },
        body: { version, weeks },
      }),
      () => {
        this.toaster.show('Semaines enregistrées.', { tone: 'success' });
        this.load();
      },
    );
  }
}
