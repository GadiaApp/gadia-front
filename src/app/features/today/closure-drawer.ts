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
  AeButton,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';

import { spanOf, writeField } from './day-texts';

type Choices = Response<'schedules.choices'>;

const DAY = { from: 8 * 60, to: 18 * 60 };

/**
 * Closes a room for a period, for works or an exam. Its lessons are not cancelled: they wait for a
 * decision in the day.
 */
@Component({
  selector: 'gadia-closure-drawer',
  imports: [AeBanner, AeButton, AeField, AeFooter, AeInput, AeModal],
  template: `
    <ae-modal
      width="480px"
      placement="side"
      heading="Fermer une salle"
      description="Ses cours attendent ensuite une autre salle dans « Aujourd’hui »."
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="closure"
        class="flex flex-col gap-4"
        (submit)="$event.preventDefault(); save()"
      >
        @if (problem() || change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <ae-field label="Salle">
          <select #which aeInput required (change)="roomId.set(which.value)">
            <option value="">Choisissez une salle</option>
            @for (room of rooms(); track room.id) {
              <option [value]="room.id" [selected]="room.id === roomId()">
                {{ room.name }}
              </option>
            }
          </select>
        </ae-field>
        <ae-field label="Pourquoi" help="Tout le personnel peut le lire.">
          <input
            #why
            aeInput
            required
            autocomplete="off"
            maxlength="100"
            placeholder="Travaux, examen"
            (input)="title.set(why.value)"
          />
        </ae-field>
        <div class="grid gap-3 sm:grid-cols-2">
          <ae-field label="Début">
            <input
              #first
              aeInput
              required
              type="datetime-local"
              [value]="start()"
              (change)="start.set(first.value)"
            />
          </ae-field>
          <ae-field
            label="Fin"
            [error]="
              start() && end() && !span()
                ? 'La fin doit être après le début.'
                : undefined
            "
          >
            <input
              #last
              aeInput
              required
              type="datetime-local"
              [value]="end()"
              (change)="end.set(last.value)"
            />
          </ae-field>
        </div>
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Annuler</button>
        <button
          aeButton
          type="submit"
          form="closure"
          variant="primary"
          [disabled]="!span() || !roomId() || !title().trim()"
          [loading]="change.sending()"
        >
          Fermer la salle
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClosureDrawer implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown = takeUntilDestroyed<Choices>();
  protected readonly change = injectChange();

  /** The day that the page shows */
  readonly day = input.required<string>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly rooms = signal<Choices['rooms']>([]);
  protected readonly roomId = signal('');
  protected readonly title = signal('');
  protected readonly start = linkedSignal(() =>
    writeField(this.day(), DAY.from),
  );
  protected readonly end = linkedSignal(() => writeField(this.day(), DAY.to));
  protected readonly span = computed(() => spanOf(this.start(), this.end()));
  protected readonly problem = signal('');

  ngOnInit() {
    this.api
      .call('schedules.choices', { query: { day: this.day() } })
      .pipe(this.whileShown)
      .subscribe({
        next: ({ rooms }) => this.rooms.set(rooms),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected save() {
    const span = this.span();
    const room = this.rooms().find(({ id }) => id === this.roomId());
    if (!span || !room) return;
    const body = {
      ...span,
      roomId: room.id,
      title: this.title().trim(),
      kind: 'closure' as const,
    };
    this.change.send(this.api.call('bookings.create', { body }), () =>
      this.done.emit(`Salle ${room.name} fermée.`),
    );
  }
}
