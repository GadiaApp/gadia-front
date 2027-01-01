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
import {
  AeBanner,
  AeField,
  AeInput,
  AeRadioGroup,
  AeStepForm,
  ChoiceOption,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, isDown } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { today } from '@shared/dates';

import {
  Announced,
  Child,
  FamilyReason,
  Length,
  OTHER,
  periodOf,
  tomorrow,
} from './family-texts';

const LENGTHS: ChoiceOption<Length>[] = [
  { value: 'day', label: 'Un jour entier' },
  { value: 'half', label: 'Une demi-journée' },
  { value: 'hours', label: 'Des heures précises' },
  { value: 'days', label: 'Plusieurs jours' },
];

const HALVES: ChoiceOption<Announced['half']>[] = [
  { value: 'morning', label: 'Le matin', hint: 'Jusqu’à 13 h' },
  { value: 'afternoon', label: 'L’après-midi', hint: 'À partir de 13 h' },
];

/**
 * Tells the school that a child will be away. The roll calls then show it to the teachers, who
 * never read why.
 */
@Component({
  selector: 'gadia-announce-form',
  imports: [AeBanner, AeField, AeInput, AeRadioGroup, AeStepForm],
  template: `
    <ae-step-form
      class="mx-auto max-w-2xl"
      heading="Annoncer une absence"
      action="Prévenir l’établissement"
      [ready]="isReady()"
      [sending]="change.sending()"
      [error]="isNetworkLost() ? 'Le message n’est pas parti' : undefined"
      (next)="send()"
      (closed)="closed.emit()"
    >
      @if (!isNetworkLost() && (change.problem() || problem()); as text) {
        <ae-banner tone="danger">{{ text }}</ae-banner>
      }
      @if (children().length > 1) {
        <ae-field label="Enfant">
          <select #who aeInput (change)="childId.set(who.value)">
            @for (one of children(); track one.pupil.id) {
              <option
                [value]="one.pupil.id"
                [selected]="one.pupil.id === childId()"
              >
                {{ one.pupil.firstName }}
              </option>
            }
          </select>
        </ae-field>
      } @else {
        <p class="ae-body ae-strong">{{ children()[0].pupil.firstName }}</p>
      }
      <div class="flex flex-col gap-2">
        <p class="ae-label" aria-hidden="true">Combien de temps</p>
        <ae-radio-group
          label="Combien de temps"
          [options]="lengths"
          [(value)]="length"
        />
      </div>
      <ae-field [label]="length() === 'days' ? 'Premier jour' : 'Jour'">
        <input
          #first
          aeInput
          type="date"
          required
          [min]="today"
          [value]="day()"
          (input)="day.set(first.value)"
        />
      </ae-field>
      @switch (length()) {
        @case ('days') {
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
        @case ('half') {
          <div class="flex flex-col gap-2">
            <p class="ae-label" aria-hidden="true">Moment</p>
            <ae-radio-group
              label="Moment"
              [options]="halves"
              [(value)]="half"
            />
          </div>
        }
        @case ('hours') {
          <div class="grid grid-cols-2 gap-3">
            <ae-field label="De">
              <input
                #start
                aeInput
                type="time"
                required
                [value]="from()"
                (input)="from.set(start.value)"
              />
            </ae-field>
            <ae-field
              label="À"
              [error]="
                from() && to() && to() <= from()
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
          </div>
        }
      }
      <ae-field label="Pourquoi">
        <select #why aeInput required (change)="reasonId.set(why.value)">
          <option value="" [selected]="!reasonId()">Choisissez un motif</option>
          @for (one of reasons(); track one.id) {
            <option [value]="one.id" [selected]="one.id === reasonId()">
              {{ one.name }}
            </option>
          }
          <option [value]="other" [selected]="reasonId() === other">
            Autre raison
          </option>
        </select>
      </ae-field>
      <ae-field
        [label]="reasonId() === other ? 'Précisez' : 'Précisez, facultatif'"
        help="Inutile de donner des détails de santé."
      >
        <textarea
          #typed
          aeInput
          rows="3"
          maxlength="1000"
          [value]="text()"
          (input)="text.set(typed.value)"
        ></textarea>
      </ae-field>
    </ae-step-form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnnounceForm implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown = takeUntilDestroyed<{
    reasons: FamilyReason[];
  }>();
  protected readonly change = injectChange();
  protected readonly lengths = LENGTHS;
  protected readonly halves = HALVES;
  protected readonly other = OTHER;
  protected readonly today = today();

  /** Only those for whom the person can write */
  readonly children = input.required<Child[]>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly childId = linkedSignal(() => this.children()[0].pupil.id);
  protected readonly length = signal<Length | null>('day');
  protected readonly day = signal(tomorrow(this.today));
  protected readonly lastDay = signal('');
  protected readonly half = signal<Announced['half'] | null>('morning');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly reasonId = signal('');
  protected readonly text = signal('');
  protected readonly reasons = signal<FamilyReason[]>([]);
  protected readonly problem = signal('');
  protected readonly isNetworkLost = signal(false);

  private readonly period = computed(() =>
    periodOf({
      length: this.length()!,
      day: this.day(),
      lastDay: this.lastDay(),
      half: this.half()!,
      from: this.from(),
      to: this.to(),
    }),
  );
  protected readonly isReady = computed(
    () =>
      this.period() !== null &&
      this.reasonId() !== '' &&
      (this.reasonId() !== OTHER || this.text().trim() !== ''),
  );

  ngOnInit() {
    this.api
      .call('family_attendance.reasons')
      .pipe(this.whileShown)
      .subscribe({
        next: ({ reasons }) => this.reasons.set(reasons),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected send() {
    const period = this.period();
    if (!period) return;
    this.isNetworkLost.set(false);
    const reasonId = this.reasonId() === OTHER ? null : this.reasonId();
    const body = { ...period, reasonId, text: this.text().trim() || null };
    this.change.send(
      this.api.call('family_attendance.create', {
        params: { id: this.childId() },
        body,
      }),
      () => this.done.emit('Absence annoncée. L’établissement est prévenu.'),
      (failure) => {
        this.isNetworkLost.set(isDown(failure));
        return describeFailure(failure);
      },
    );
  }
}
