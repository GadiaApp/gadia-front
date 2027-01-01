import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  AeBanner,
  AeButton,
  AeField,
  AeFooter,
  AeInput,
  AeLine,
  AeLines,
  AeLineText,
  AeLink,
  AeModal,
  AeRadioGroup,
  ChoiceOption,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { today } from '@shared/dates';
import { listedName, nameOf } from '@shared/person-name';

import { Announced } from '../family/family-texts';
import { Answer, PupilSearch } from '../study/pupil-search';
import { classOf, Reason } from './absence-texts';
import { announcedPeriod, Kind } from './announce-texts';

export type Someone = Answer['pupils'][number]['pupil'];

const KINDS: ChoiceOption<Kind>[] = [
  { value: 'day', label: 'Absent un jour entier' },
  { value: 'half', label: 'Absent une demi-journée' },
  { value: 'late', label: 'Arrive en retard' },
  { value: 'early', label: 'Part plus tôt' },
  { value: 'hours', label: 'Absent à des heures précises' },
  { value: 'days', label: 'Absent plusieurs jours' },
];

const HALVES: ChoiceOption<Announced['half']>[] = [
  { value: 'morning', label: 'Le matin', hint: 'Jusqu’à 13 h' },
  { value: 'afternoon', label: 'L’après-midi', hint: 'À partir de 13 h' },
];

/**
 * Notes what a family says on the telephone or at the office, as if it had written it in Gadia.
 * The teachers then read it in their roll call, without the reason.
 */
@Component({
  selector: 'gadia-announce-drawer',
  imports: [
    AeBanner,
    AeButton,
    AeField,
    AeFooter,
    AeInput,
    AeLine,
    AeLines,
    AeLineText,
    AeLink,
    AeModal,
    AeRadioGroup,
    PupilSearch,
    RouterLink,
  ],
  template: `
    <ae-modal
      width="480px"
      placement="side"
      heading="Annoncer une absence ou un retard"
      description="Pour une famille qui a prévenu l’établissement."
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="announce"
        class="flex flex-col gap-5"
        (submit)="$event.preventDefault(); save()"
      >
        @if (problem() || change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        @if (chosen(); as one) {
          <div class="flex items-center justify-between gap-3">
            <p class="ae-body">
              <strong>{{ nameOf(one) }}</strong
              ><span class="ae-small ae-muted block">{{ classOf(one) }}</span>
              @if (!pupil()) {
                <a
                  aeLink
                  class="ae-ui"
                  [routerLink]="['/absences/eleves', one.id]"
                  >Voir ses absences et ses annonces</a
                >
              }
            </p>
            @if (!pupil()) {
              <button
                aeButton
                type="button"
                size="sm"
                (click)="chosen.set(null)"
              >
                Changer d’élève
              </button>
            }
          </div>
        } @else {
          <gadia-pupil-search
            label="Chercher un élève"
            (found)="found.set($event)"
            (failed)="problem.set($event)"
          />
          @if (found(); as answer) {
            <ul aeLines aria-label="Élèves trouvés">
              @for (one of answer.pupils; track one.pupil.id) {
                <li aeLine>
                  <div aeLineText>
                    <p class="ae-body ae-strong">{{ listedName(one.pupil) }}</p>
                    <p class="ae-small ae-muted">{{ classOf(one.pupil) }}</p>
                  </div>
                  <button
                    aeButton
                    type="button"
                    size="sm"
                    (click)="choose(one.pupil)"
                  >
                    Choisir<span class="ae-sr">
                      {{ nameOf(one.pupil) }}, {{ classOf(one.pupil) }}</span
                    >
                  </button>
                </li>
              } @empty {
                <li class="ae-ui ae-muted">Aucun élève trouvé.</li>
              }
            </ul>
          }
        }
        @if (chosen()) {
          <div class="flex flex-col gap-2">
            <p class="ae-label" aria-hidden="true">Ce que dit la famille</p>
            <ae-radio-group
              label="Ce que dit la famille"
              [options]="kinds"
              [(value)]="kind"
            />
          </div>
          <ae-field [label]="kind() === 'days' ? 'Premier jour' : 'Jour'">
            <input
              #first
              aeInput
              type="date"
              required
              [value]="day()"
              (input)="day.set(first.value)"
            />
          </ae-field>
          @if (kind() === 'days') {
            <ae-field
              label="Dernier jour"
              [error]="
                lastDay() && lastDay() <= day()
                  ? 'Le dernier jour vient après le premier.'
                  : undefined
              "
            >
              <input
                #last
                aeInput
                type="date"
                required
                [min]="day()"
                [value]="lastDay()"
                (input)="lastDay.set(last.value)"
              />
            </ae-field>
          }
          @if (kind() === 'half') {
            <ae-radio-group
              label="Moment"
              [options]="halves"
              [(value)]="half"
            />
          }
          <div class="grid grid-cols-2 gap-3 empty:hidden">
            @if (kind() === 'early' || kind() === 'hours') {
              <ae-field [label]="kind() === 'early' ? 'Part à' : 'De'">
                <input
                  #start
                  aeInput
                  type="time"
                  required
                  [value]="from()"
                  (input)="from.set(start.value)"
                />
              </ae-field>
            }
            @if (kind() === 'late' || kind() === 'hours') {
              <ae-field
                [label]="kind() === 'late' ? 'Arrive à' : 'À'"
                [error]="
                  kind() === 'hours' && from() && to() && to() <= from()
                    ? 'La fin vient après le début.'
                    : undefined
                "
              >
                <input
                  #end
                  aeInput
                  type="time"
                  required
                  [value]="to()"
                  (input)="to.set(end.value)"
                />
              </ae-field>
            }
          </div>
          <ae-field label="Motif, facultatif">
            <select #why aeInput (change)="reasonId.set(why.value)">
              <option value="" [selected]="!reasonId()">
                Pas encore connu
              </option>
              @for (one of reasons(); track one.id) {
                <option [value]="one.id" [selected]="one.id === reasonId()">
                  {{ one.name }}
                </option>
              }
            </select>
          </ae-field>
          <ae-field
            label="Note, facultative"
            help="Seules la vie scolaire et la direction peuvent la lire."
          >
            <textarea
              #note
              aeInput
              rows="3"
              maxlength="1000"
              [value]="text()"
              (input)="text.set(note.value)"
            ></textarea>
          </ae-field>
        }
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          type="submit"
          form="announce"
          variant="primary"
          [disabled]="!chosen() || !period()"
          [loading]="change.sending()"
        >
          Enregistrer
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnnounceDrawer implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown = takeUntilDestroyed<{ reasons: Reason[] }>();
  protected readonly change = injectChange();
  protected readonly kinds = KINDS;
  protected readonly halves = HALVES;
  protected readonly nameOf = nameOf;
  protected readonly listedName = listedName;
  protected readonly classOf = classOf;

  /** From the page of a pupil, nobody has to be looked for */
  readonly pupil = input<Someone | null>(null);
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly chosen = linkedSignal(() => this.pupil());
  protected readonly found = signal<Answer | null>(null);
  protected readonly kind = signal<Kind | null>('day');
  protected readonly day = signal(today());
  protected readonly lastDay = signal('');
  protected readonly half = signal<Announced['half'] | null>('morning');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly reasonId = signal('');
  protected readonly text = signal('');
  private readonly every = signal<Reason[]>([]);
  protected readonly reasons = computed(() =>
    this.every().filter(({ isWithdrawn }) => !isWithdrawn),
  );
  protected readonly problem = signal('');

  protected readonly period = computed(() =>
    announcedPeriod(this.kind()!, {
      day: this.day(),
      lastDay: this.lastDay(),
      half: this.half()!,
      from: this.from(),
      to: this.to(),
    }),
  );

  ngOnInit() {
    this.api
      .call('absence_reasons.index')
      .pipe(this.whileShown)
      .subscribe({
        next: ({ reasons }) => this.every.set(reasons),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected choose(pupil: Someone) {
    this.chosen.set(pupil);
    this.found.set(null);
  }

  protected save() {
    const [pupil, period] = [this.chosen(), this.period()];
    if (!pupil || !period) return;
    const body = {
      ...period,
      reasonId: this.reasonId() || null,
      text: this.text().trim() || null,
    };
    this.change.send(
      this.api.call('absence_statements.create', {
        params: { id: pupil.id },
        body,
      }),
      () => this.done.emit(`Annonce enregistrée pour ${nameOf(pupil)}.`),
    );
  }
}
