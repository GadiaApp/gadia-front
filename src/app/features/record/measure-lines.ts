import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeBadge,
  AeBanner,
  AeButton,
  AeIconButton,
  AeLine,
  AeLines,
  AeLineText,
  AeMenu,
  AeMenuItem,
  AePanelTrigger,
  AeToaster,
} from '@gadia/aether-ui';

import { Abilities } from '@core/abilities';
import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';
import { formatDay } from '@shared/dates';
import { listedName, nameOf } from '@shared/person-name';

import { classOf } from '../absences/absence-texts';
import { LettersDrawer } from '../absences/letters-drawer';
import { LiftDialog } from './lift-dialog';
import { MeasureDrawer } from './measure-drawer';
import { PronounceDialog } from './pronounce-dialog';
import {
  hasOutcome,
  isDue,
  isPunishment,
  isSuspended,
  Measure,
  MEASURE_NAMES,
  outcomeTexts,
  shownText,
  signedText,
  stateOf,
  whenOf,
} from './record-texts';
import { RemoveDialog } from './remove-dialog';

type Opened = 'edit' | 'pronounce' | 'lift' | 'cancel' | 'letter';

/**
 * Punishments and sanctions, one under the other, with what the reader can do of each one
 */
@Component({
  selector: 'gadia-measure-lines',
  imports: [
    AeBadge,
    AeBanner,
    AeButton,
    AeIconButton,
    AeLine,
    AeLines,
    AeLineText,
    AeMenu,
    AeMenuItem,
    AePanelTrigger,
    LettersDrawer,
    LiftDialog,
    MeasureDrawer,
    PronounceDialog,
    RemoveDialog,
    RouterLink,
  ],
  template: `
    @if (!opened() && change.problem(); as text) {
      <ae-banner tone="danger">{{ text }}</ae-banner>
    }
    <ul aeLines layout="roomy" [attr.aria-label]="label()">
      @for (one of measures(); track one.id) {
        <li aeLine>
          <div aeLineText>
            <p class="ae-body ae-strong">
              @if (samePupil()) {
                {{ names[one.type] }}
              } @else {
                {{ listedName(one.pupil) }}
                <span class="ae-ui ae-muted">{{ classOf(one.pupil) }}</span>
              }
            </p>
            @if (!samePupil()) {
              <p class="ae-ui">{{ names[one.type] }}</p>
            }
            @if (whenOf(one); as when) {
              <p class="ae-small">{{ when }}</p>
            }
            <p class="ae-small whitespace-pre-line break-words">
              Motif : {{ one.reason }}
            </p>
            @if (one.task) {
              <p class="ae-small whitespace-pre-line break-words">
                À faire : {{ one.task }}
              </p>
            }
            <p class="ae-small ae-muted">{{ originOf(one) }}</p>
            @if (one.state !== 'prepared' && one.state !== 'cancelled') {
              <p class="ae-small ae-muted">
                {{ shownText(one) }}.
                @if (one.isShown) {
                  {{ signedText(one) }}.
                }
              </p>
            }
            <span class="flex flex-wrap gap-2">
              <ae-badge [tone]="stateOf(one).tone">{{
                stateOf(one).label
              }}</ae-badge>
              @if (isSuspended(one)) {
                <ae-badge tone="info">Avec sursis</ae-badge>
              }
            </span>
          </div>
          @if (!readonly()) {
            <div
              role="group"
              class="flex flex-wrap items-center gap-2"
              [attr.aria-label]="names[one.type] + ', ' + nameOf(one.pupil)"
            >
              @if (one.state === 'prepared' && canPronounce) {
                <button
                  aeButton
                  size="sm"
                  variant="primary"
                  (click)="open('pronounce', one)"
                >
                  Décider
                </button>
              }
              @if (one.state === 'given' && hasOutcome(one) && isDue(one)) {
                <button
                  aeButton
                  size="sm"
                  [disabled]="change.sending()"
                  (click)="conclude(one, 'done')"
                >
                  {{ outcomeTexts(one.type)[0] }}
                </button>
                <button
                  aeButton
                  size="sm"
                  [disabled]="change.sending()"
                  (click)="conclude(one, 'missed')"
                >
                  {{ outcomeTexts(one.type)[1] }}
                </button>
              }
              @if (hasMenu(one)) {
                <button
                  aeIconButton
                  outlined
                  icon="dots-three"
                  [label]="'Autres actions pour ' + nameOf(one.pupil)"
                  [aePanelTrigger]="more"
                ></button>
              }
              <ae-menu #more [label]="'Actions pour ' + nameOf(one.pupil)">
                @if (canEdit(one)) {
                  <button aeMenuItem (click)="more.close(); open('edit', one)">
                    Modifier
                  </button>
                }
                @if (one.state === 'done' || one.state === 'missed') {
                  <button aeMenuItem (click)="more.close(); undo(one)">
                    {{
                      one.state === 'done'
                        ? outcomeTexts(one.type)[1]
                        : outcomeTexts(one.type)[0]
                    }}
                  </button>
                }
                @if (canPublish(one)) {
                  <button
                    aeMenuItem
                    (click)="more.close(); publish(one, 'now')"
                  >
                    Montrer à la famille maintenant
                  </button>
                  @if (one.shownFrom) {
                    <button
                      aeMenuItem
                      (click)="more.close(); publish(one, 'held')"
                    >
                      Garder pour plus tard
                    </button>
                  }
                }
                @if (canLift(one)) {
                  <button aeMenuItem (click)="more.close(); open('lift', one)">
                    Lever le sursis
                  </button>
                }
                @if (canWrite(one)) {
                  <button
                    aeMenuItem
                    (click)="more.close(); open('letter', one)"
                  >
                    Faire un courrier
                  </button>
                }
                @if (one.incidentId && !insideIncident()) {
                  <a
                    aeMenuItem
                    [routerLink]="'/suivi/incidents/' + one.incidentId"
                    >Voir l’incident</a
                  >
                }
                @if (canHandle && !samePupil()) {
                  <a aeMenuItem [routerLink]="'/suivi/eleves/' + one.pupil.id"
                    >Voir le dossier de l’élève</a
                  >
                }
                @if (canEdit(one)) {
                  <button
                    aeMenuItem
                    danger
                    (click)="more.close(); open('cancel', one)"
                  >
                    Annuler
                    {{ isPunishment(one.type) ? 'la punition' : 'la mesure' }}
                  </button>
                }
              </ae-menu>
            </div>
          }
        </li>
      }
    </ul>
    @if (chosen(); as one) {
      @switch (opened()) {
        @case ('edit') {
          <gadia-measure-drawer
            [measure]="one"
            (done)="finish($event)"
            (closed)="opened.set(null)"
          />
        }
        @case ('pronounce') {
          <gadia-pronounce-dialog
            [measure]="one"
            (done)="finish($event)"
            (closed)="opened.set(null)"
          />
        }
        @case ('lift') {
          <gadia-lift-dialog
            [measure]="one"
            (done)="finish($event)"
            (closed)="opened.set(null)"
          />
        }
        @case ('letter') {
          <gadia-letters-drawer
            [topic]="{ pupils: [one.pupil], absences: [], measureId: one.id }"
            (done)="finish($event)"
            (closed)="opened.set(null)"
          />
        }
        @case ('cancel') {
          <gadia-remove-dialog
            [heading]="'Annuler : ' + names[one.type].toLowerCase()"
            verb="Annuler cette mesure"
            [problem]="change.problem()"
            [sending]="change.sending()"
            (confirmed)="cancel(one)"
            (closed)="opened.set(null)"
          >
            {{
              one.isShown
                ? 'La famille verra qu’elle est annulée, sans le motif.'
                : 'La famille n’en saura rien.'
            }}
          </gadia-remove-dialog>
        }
      }
    }
  `,
  host: { class: 'flex flex-col gap-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeasureLines {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  private readonly abilities = inject(Abilities);
  protected readonly change = injectChange();
  protected readonly names = MEASURE_NAMES;
  protected readonly nameOf = nameOf;
  protected readonly listedName = listedName;
  protected readonly classOf = classOf;
  protected readonly whenOf = whenOf;
  protected readonly stateOf = stateOf;
  protected readonly shownText = shownText;
  protected readonly signedText = signedText;
  protected readonly isSuspended = isSuspended;
  protected readonly isPunishment = isPunishment;
  protected readonly hasOutcome = hasOutcome;
  protected readonly isDue = isDue;
  protected readonly outcomeTexts = outcomeTexts;

  readonly label = input.required<string>();
  readonly measures = input.required<Measure[]>();

  /** The page is already about one pupil */
  readonly samePupil = input(false, { transform: booleanAttribute });
  readonly insideIncident = input(false, { transform: booleanAttribute });
  readonly readonly = input(false, { transform: booleanAttribute });
  readonly changed = output<void>();

  protected readonly canHandle = this.abilities.can('record.handle');
  protected readonly canPronounce = this.abilities.can('sanction.pronounce');
  protected readonly opened = signal<Opened | null>(null);
  protected readonly chosen = signal<Measure | null>(null);

  protected originOf(one: Measure) {
    const by = `par ${nameOf(one.writtenBy)}`;
    if (one.state === 'prepared')
      return one.heardOn
        ? `Préparée ${by}. Élève entendu le ${formatDay(one.heardOn)}.`
        : `Préparée ${by}. Élève pas encore entendu.`;
    const board =
      one.decidedBy === 'board'
        ? ', sur décision du conseil de discipline'
        : '';
    const given = isPunishment(one.type)
      ? `Donnée ${by}`
      : `Décidée par ${nameOf(one.author)}`;
    return `${given}, le ${formatDay(one.givenOn!)}${board}.`;
  }

  /** What the management has decided only changes with the management */
  private reaches(one: Measure) {
    return isPunishment(one.type) || this.canPronounce;
  }

  protected canEdit(one: Measure) {
    if (one.state === 'cancelled') return false;
    if (!this.canHandle) return isPunishment(one.type) && !one.isShown;
    return one.state === 'prepared' || this.reaches(one);
  }

  protected canPublish(one: Measure) {
    const isGiven = one.state !== 'prepared' && one.state !== 'cancelled';
    return this.canHandle && isGiven && !one.isShown && this.reaches(one);
  }

  protected canLift(one: Measure) {
    return this.canPronounce && one.state === 'given' && isSuspended(one);
  }

  protected canWrite(one: Measure) {
    return (
      this.canHandle &&
      one.isShown &&
      one.state !== 'cancelled' &&
      this.abilities.can('attendance.handle')
    );
  }

  protected hasMenu(one: Measure) {
    return (
      this.canEdit(one) ||
      (this.canHandle && (!this.samePupil() || !!one.incidentId)) ||
      one.state === 'done' ||
      one.state === 'missed'
    );
  }

  protected open(what: Opened, one: Measure) {
    this.change.problem.set('');
    this.chosen.set(one);
    this.opened.set(what);
  }

  protected undo(one: Measure) {
    this.conclude(one, one.state === 'done' ? 'missed' : 'done');
  }

  protected conclude(
    { id, version, type }: Measure,
    outcome: 'done' | 'missed',
  ) {
    const sent = { params: { id }, body: { version, outcome } };
    const [done, missed] = outcomeTexts(type);
    this.change.send(this.api.call('measures.conclude', sent), () =>
      this.finish(
        `Noté : ${(outcome === 'done' ? done : missed).toLowerCase()}.`,
      ),
    );
  }

  protected publish({ id, version }: Measure, publication: 'now' | 'held') {
    const sent = { params: { id }, body: { version, publication } };
    this.change.send(this.api.call('measures.publish', sent), () =>
      this.finish(
        publication === 'now'
          ? 'La famille peut le lire.'
          : 'Gardé : la famille ne le voit pas.',
      ),
    );
  }

  protected cancel({ id, version }: Measure) {
    const sent = { params: { id }, body: { version } };
    this.change.send(this.api.call('measures.cancel', sent), () =>
      this.finish('Mesure annulée.'),
    );
  }

  protected finish(text: string) {
    this.opened.set(null);
    this.toaster.show(text, { tone: 'success' });
    this.changed.emit();
  }
}
