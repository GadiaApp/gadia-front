import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  AeButton,
  AeChoiceList,
  AeFooter,
  AeIconButton,
  AeSheet,
  ChoiceOption,
} from '@gadia/aether-ui';

import { Noted, PRESENT, Pupil, RollCall } from '@core/roll-call-content';
import { nameOf } from '@shared/person-name';

import { writeMinute } from '../timetable/schedule';
import { EXIT_PLACES, ExitPlace, withinLesson } from './roll-call-list';

const PLACES: ChoiceOption<ExitPlace>[] = [
  { value: 'school_life', label: EXIT_PLACES.school_life, icon: 'buildings' },
  { value: 'infirmary', label: EXIT_PLACES.infirmary, icon: 'first-aid' },
  { value: 'excluded', label: EXIT_PLACES.excluded, icon: 'sign-out' },
];

/** What the teacher writes about a pupil, besides the roll call */
export type Told = 'entry' | 'punishment' | 'incident';

/**
 * What happens less often than an absence or a delay: a pupil goes out of the lesson, or does
 * not have to follow it.
 */
@Component({
  selector: 'gadia-pupil-sheet',
  imports: [AeButton, AeChoiceList, AeFooter, AeIconButton, AeSheet],
  template: `
    <ae-sheet
      [heading]="name()"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <div class="flex flex-col gap-4">
        @if (canGoOut()) {
          <p class="ae-body ae-strong" aria-hidden="true">Sort du cours</p>
          <ae-choice-list
            cards
            label="Sort du cours"
            [options]="places"
            [(value)]="place"
          />
          @if (place()) {
            <div class="flex items-center gap-2">
              <span class="ae-body flex-1">Heure de sortie</span>
              <button
                aeIconButton
                outlined
                icon="minus"
                label="Une minute plus tôt"
                (click)="shift(-1)"
              ></button>
              <strong class="ae-body ae-num w-20 text-center" role="status">
                {{ hour() }}
              </strong>
              <button
                aeIconButton
                outlined
                icon="plus"
                label="Une minute plus tard"
                (click)="shift(1)"
              ></button>
            </div>
          }
        }
      </div>
      <div aeFooter class="flex w-full flex-col gap-2">
        @if (canGoOut() && place(); as chosen) {
          <button
            aeButton
            variant="primary"
            size="lg"
            block
            (click)="goOut(chosen)"
          >
            Noter la sortie
          </button>
        }
        @if (noted().state !== 'exempted') {
          <button aeButton icon="file-text" block (click)="exempt()">
            Dispenser de ce cours
          </button>
        }
        @if (canTell()) {
          <button
            aeButton
            icon="note-pencil"
            block
            (click)="told.emit('entry')"
          >
            Écrire dans le carnet
          </button>
          <button aeButton block (click)="told.emit('punishment')">
            Donner une punition
          </button>
          <button aeButton icon="flag" block (click)="told.emit('incident')">
            Signaler un incident
          </button>
        }
        @if (isOther()) {
          <button aeButton block (click)="chosen.emit(present)">
            Remettre présent
          </button>
        }
        <button aeButton variant="quiet" block (click)="closed.emit()">
          Fermer
        </button>
      </div>
    </ae-sheet>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PupilSheet {
  readonly pupil = input.required<Pupil>();
  readonly noted = input.required<Noted>();
  readonly lesson = input.required<RollCall['lesson']>();

  /** Minute of the day, when the sheet opens */
  readonly now = input.required<number>();
  readonly chosen = output<Noted>();
  /** Writing about the pupil needs the network, unlike the roll call */
  readonly canTell = input(false);
  readonly told = output<Told>();
  readonly closed = output<void>();

  protected readonly places = PLACES;
  protected readonly present = PRESENT;
  protected readonly place = signal<ExitPlace | null>(null);
  protected readonly minute = linkedSignal(() =>
    withinLesson(this.lesson(), this.now()),
  );
  protected readonly name = computed(() => nameOf(this.pupil()));
  protected readonly hour = computed(() => writeMinute(this.minute()));

  /** Somebody absent does not go out, and one who is out has to come back first */
  protected readonly canGoOut = computed(() => {
    const { state, exit } = this.noted();
    return (
      state !== 'absent' &&
      state !== 'exempted' &&
      (!exit || exit.returnMinute !== null)
    );
  });
  protected readonly isOther = computed(() => {
    const { state, exit } = this.noted();
    return state !== 'present' || exit !== null;
  });

  protected shift(count: -1 | 1) {
    this.minute.update((minute) => withinLesson(this.lesson(), minute + count));
  }

  /** Somebody late stays late: they were there before they went out */
  protected goOut(to: ExitPlace) {
    const { state, lateMinutes } = this.noted();
    const exit = { to, minute: this.minute(), returnMinute: null };
    this.chosen.emit({ state, lateMinutes, exit });
  }

  protected exempt() {
    this.chosen.emit({ ...PRESENT, state: 'exempted' });
  }
}
