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
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeBadge,
  AeBanner,
  AeBreadcrumbs,
  AeButton,
  AeCounts,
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

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { formatDay, formatMoment } from '@shared/dates';
import { permissionText, regimeText } from '@shared/leave-texts';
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
import { Exemption, ExemptionDrawer } from './exemption-drawer';
import { AnnounceDrawer } from './announce-drawer';
import { FamilyMessage, FamilyMessages } from './family-messages';
import { countYear, exemptionDays, thresholdText } from './half-day-texts';
import { HandleDrawer, ToHandle } from './handle-drawer';
import { LeaveDrawer } from './leave-drawer';
import { LettersDrawer, LetterTopic } from './letters-drawer';

type Month = History['months'][number];
type PastAbsence = History['absences'][number];

/**
 * Absences and late arrivals of a pupil since the start of the year, the last ones first, with the
 * half-days that they make and the subjects that the pupil is exempted from.
 */
@Component({
  selector: 'gadia-pupil-history',
  imports: [
    AeAbsenceFileChip,
    AeActions,
    AnnounceDrawer,
    AeAttendanceChip,
    AeBadge,
    AeBanner,
    AeBreadcrumbs,
    AeButton,
    AeCounts,
    AeEmptyState,
    AeLine,
    AeLines,
    AeLineText,
    AeSkeletonRows,
    ExemptionDrawer,
    FamilyMessages,
    HandleDrawer,
    LeaveDrawer,
    LettersDrawer,
    PageLayout,
    RouterLink,
  ],
  template: `
    <gadia-page-layout>
      <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div class="flex min-w-0 flex-col gap-1.5">
          <ae-breadcrumbs [items]="path()" />
          <h1 class="ae-pagehead__title">
            {{ history() ? nameOf(history()!.pupil) : 'Absences d’un élève' }}
          </h1>
          <p class="ae-ui ae-muted min-h-[1lh]">{{ summary() }}</p>
        </div>
        @if (history()) {
          <div class="flex flex-wrap gap-2">
            @if (hasRecord) {
              <a aeButton [routerLink]="'/suivi/eleves/' + id()">Suivi</a>
            }
            <button aeButton (click)="write()">Faire un courrier</button>
            <button aeButton variant="primary" (click)="isAnnouncing.set(true)">
              Annoncer une absence
            </button>
          </div>
        }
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
        @for (one of toFollow(); track one.month) {
          <ae-banner tone="info" [heading]="'À suivre : ' + thresholdText(one)">
            Gadia ne signale rien tout seul à l’académie.
            <button
              aeActions
              aeButton
              size="sm"
              [disabled]="change.sending()"
              (click)="follow(one, true)"
            >
              Noter comme suivi
            </button>
          </ae-banner>
        }
        @if (change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <div class="flex flex-col gap-6 lg:flex-row lg:items-start">
          <div class="flex min-w-0 flex-1 flex-col gap-6">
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
                          {{ fullDay(one.date) }},
                          {{ spanOf(one).toLowerCase() }}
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
                            <ae-absence-file-chip
                              [state]="stateOf(one.handling)"
                            />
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
                <h2 id="messages" class="ae-heading">
                  Annonces et messages de la famille
                </h2>
                <gadia-family-messages
                  withPeriod
                  [messages]="known.statements"
                  (withdrawn)="withdraw($event)"
                />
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
          </div>
          <aside
            class="flex flex-col gap-6 lg:w-80 lg:flex-none"
            aria-label="Résumé"
          >
            <div class="flex flex-col gap-3">
              <ae-counts
                heading="Cette année"
                layout="list"
                [counts]="counts()"
              />
              @if (halvesToCheck(); as total) {
                <p class="ae-small ae-muted">
                  {{ counted(total, 'demi-journée', 'demi-journées') }} à
                  vérifier : il manque un appel.
                </p>
              }
              @for (one of followed(); track one.month) {
                <p class="ae-small">
                  {{ thresholdText(one) }} : suivi par
                  {{ nameOf(one.handled!.by) }}, le
                  {{ formatMoment(one.handled!.at) }}.
                  <button
                    type="button"
                    class="ae-link"
                    [disabled]="change.sending()"
                    (click)="follow(one, false)"
                  >
                    Annuler ce suivi
                  </button>
                </p>
              }
            </div>
            <section class="flex flex-col gap-3" aria-labelledby="exemptions">
              <h2 id="exemptions" class="ae-heading">Dispenses</h2>
              @if (known.exemptions.length) {
                <ul aeLines>
                  @for (one of known.exemptions; track one.id) {
                    <li aeLine>
                      <div aeLineText>
                        <p class="ae-body ae-strong">{{ one.subject.name }}</p>
                        <p class="ae-small ae-muted">
                          {{ exemptionDays(one) }}
                        </p>
                        @if (one.mustAttend) {
                          <p class="ae-small">Vient quand même en cours</p>
                        }
                      </div>
                      <div
                        role="group"
                        class="flex flex-wrap gap-2"
                        [attr.aria-label]="'Dispense, ' + one.subject.name"
                      >
                        <button aeButton size="sm" (click)="exempted.set(one)">
                          Modifier
                        </button>
                        <button
                          aeButton
                          size="sm"
                          variant="quiet"
                          [disabled]="change.sending()"
                          (click)="removeExemption(one)"
                        >
                          Retirer
                        </button>
                      </div>
                    </li>
                  }
                </ul>
              } @else {
                <p class="ae-ui ae-muted">Aucune dispense cette année.</p>
              }
              <button
                aeButton
                icon="plus"
                class="self-start"
                (click)="isExempting.set(true)"
              >
                Ajouter une dispense
              </button>
            </section>
            <section class="flex flex-col gap-3" aria-labelledby="leave">
              <h2 id="leave" class="ae-heading">Régime et sorties</h2>
              <p class="ae-ui">{{ regimeText(known.leave) }}</p>
              <p class="ae-ui">{{ permissionText(known.leave) }}</p>
              <button
                aeButton
                class="self-start"
                (click)="isChangingLeave.set(true)"
              >
                Modifier<span class="ae-sr"> le régime et les sorties</span>
              </button>
            </section>
            @if (known.letters.length) {
              <section class="flex flex-col gap-3" aria-labelledby="letters">
                <h2 id="letters" class="ae-heading">Courriers</h2>
                <ul aeLines>
                  @for (one of known.letters; track one.id) {
                    <li aeLine>
                      <div aeLineText>
                        <p class="ae-body ae-strong">{{ one.name }}</p>
                        <p class="ae-small ae-muted">
                          À {{ listed(one.recipients) }}, fait par
                          {{ nameOf(one.by) }}, le {{ formatMoment(one.at) }}
                        </p>
                      </div>
                      <a
                        aeButton
                        size="sm"
                        download
                        [href]="'/api/letters/' + one.id + '/file'"
                        >Télécharger<span class="ae-sr">
                          le courrier du {{ formatMoment(one.at) }}</span
                        ></a
                      >
                    </li>
                  }
                </ul>
              </section>
            }
          </aside>
        </div>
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
      @if (isAnnouncing()) {
        <gadia-announce-drawer
          [pupil]="history()!.pupil"
          (done)="finish($event)"
          (closed)="isAnnouncing.set(false)"
        />
      }
      @if (isChangingLeave()) {
        <gadia-leave-drawer
          [pupils]="[history()!.pupil]"
          [rule]="history()!.leave"
          (done)="finish($event)"
          (closed)="isChangingLeave.set(false)"
        />
      }
      @if (topic(); as about) {
        <gadia-letters-drawer
          [topic]="about"
          (done)="finish($event)"
          (closed)="topic.set(null)"
        />
      }
      @if (isExempting() || exempted()) {
        <gadia-exemption-drawer
          [pupilId]="id()"
          [subjects]="history()?.subjects ?? []"
          [exemption]="exempted()"
          (done)="finish($event)"
          (closed)="closeExemption()"
        />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PupilHistory {
  private readonly api = inject(ApiClient);
  protected readonly hasRecord = inject(Abilities).can('record.handle');
  private readonly toaster = inject(AeToaster);
  protected readonly change = injectChange();
  protected readonly thresholdText = thresholdText;
  protected readonly exemptionDays = exemptionDays;
  protected readonly formatMoment = formatMoment;
  protected readonly nameOf = nameOf;
  protected readonly fullDay = fullDay;
  protected readonly formatDay = formatDay;
  protected readonly counted = counted;
  protected readonly listed = listed;
  protected readonly regimeText = regimeText;
  protected readonly permissionText = permissionText;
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
      { label: 'Absences et retards', link: '/absences' },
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
  protected readonly counts = computed(() => {
    const history = this.history();
    return history ? countYear(history) : [];
  });
  private readonly reached = computed(() =>
    (this.history()?.months ?? []).filter(({ reached }) => reached > 0),
  );
  protected readonly toFollow = computed(() =>
    this.reached().filter(({ handled }) => !handled),
  );
  protected readonly followed = computed(() =>
    this.reached().filter(({ handled }) => handled),
  );
  protected readonly halvesToCheck = computed(
    () => this.history()?.halfDays.filter(({ isToCheck }) => isToCheck).length,
  );
  protected readonly isExempting = signal(false);
  protected readonly isChangingLeave = signal(false);
  protected readonly isAnnouncing = signal(false);
  protected readonly topic = signal<LetterTopic | null>(null);
  protected readonly exempted = signal<Exemption | undefined>(undefined);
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

  /** An absence that the school has accepted needs no letter */
  protected write() {
    const { pupil, absences } = this.history()!;
    this.topic.set({
      pupils: [pupil],
      absences: absences.filter(
        ({ isVoided, isJustified }) => !isVoided && !isJustified,
      ),
      month: this.reached()[0]?.month,
    });
  }

  protected follow({ month, reached }: Month, isHandled: boolean) {
    const body = { pupilId: this.id(), threshold: reached, isHandled };
    this.change.send(
      this.api.call('pupil_follow_up.handle_threshold', {
        params: { month },
        body,
      }),
      () => this.finish(isHandled ? 'Suivi noté.' : 'Suivi annulé.'),
    );
  }

  protected removeExemption({ id }: Exemption) {
    this.change.send(
      this.api.call('pupil_follow_up.remove_exemption', { params: { id } }),
      () => this.finish('Dispense retirée.'),
    );
  }

  protected closeExemption() {
    this.isExempting.set(false);
    this.exempted.set(undefined);
  }

  protected withdraw({ id }: FamilyMessage) {
    this.change.send(
      this.api.call('absence_statements.withdraw', { params: { id } }),
      () => this.finish('Annonce retirée.'),
      (failure) => {
        const text = describeFailure(failure);
        this.problem.set(text);
        return text;
      },
    );
  }

  protected finish(text: string) {
    this.handled.set(null);
    this.topic.set(null);
    this.isChangingLeave.set(false);
    this.isAnnouncing.set(false);
    this.closeExemption();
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
