import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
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
import { counted } from '@shared/texts';

import { readTime } from '../hours/week-plan';

type Free = Response<'bookings.free'>;

/**
 * Asks for a room or a piece of equipment for a part of a day. Only what is free at this time is
 * offered.
 */
@Component({
  selector: 'gadia-ask-drawer',
  imports: [AeBanner, AeButton, AeField, AeFooter, AeInput, AeModal],
  template: `
    <ae-modal
      width="480px"
      placement="side"
      [heading]="decides() ? 'Réserver' : 'Demander une réservation'"
      [description]="
        decides()
          ? undefined
          : 'La vie scolaire ou la direction vous répond ici.'
      "
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="ask"
        class="flex flex-col gap-4"
        (submit)="$event.preventDefault(); save()"
      >
        @if (problem() || change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <div class="grid gap-3 sm:grid-cols-3">
          <ae-field label="Jour">
            <input
              #date
              aeInput
              required
              type="date"
              [min]="today()"
              [value]="heldOn()"
              (change)="heldOn.set(date.value)"
            />
          </ae-field>
          <ae-field label="Début">
            <input
              #first
              aeInput
              required
              type="time"
              [value]="from()"
              (change)="from.set(first.value)"
            />
          </ae-field>
          <ae-field
            label="Fin"
            [error]="isWrong() ? 'La fin doit être après le début.' : undefined"
          >
            <input
              #last
              aeInput
              required
              type="time"
              [value]="to()"
              (change)="to.set(last.value)"
            />
          </ae-field>
        </div>
        <ae-field
          label="Salle ou matériel"
          [help]="
            free()
              ? 'Seulement ce qui est libre à cette heure.'
              : 'Choisissez d’abord le jour et les heures.'
          "
        >
          <select
            #which
            aeInput
            required
            [disabled]="!free()"
            (change)="thing.set(which.value)"
          >
            <option value="">Choisissez</option>
            @if (free()?.rooms?.length) {
              <optgroup label="Salles">
                @for (room of free()!.rooms; track room.id) {
                  <option
                    [value]="'roomId ' + room.id"
                    [selected]="thing() === 'roomId ' + room.id"
                  >
                    {{ room.name
                    }}{{
                      room.capacity
                        ? ', ' + counted(room.capacity, 'place')
                        : ''
                    }}
                  </option>
                }
              </optgroup>
            }
            @if (free()?.equipment?.length) {
              <optgroup label="Matériel">
                @for (one of free()!.equipment; track one.id) {
                  <option
                    [value]="'equipmentId ' + one.id"
                    [selected]="thing() === 'equipmentId ' + one.id"
                  >
                    {{ one.name }}
                  </option>
                }
              </optgroup>
            }
          </select>
        </ae-field>
        <ae-field label="Pour quoi faire">
          <input
            #why
            aeInput
            required
            autocomplete="off"
            maxlength="100"
            placeholder="Exposés de la 2de B"
            (input)="title.set(why.value)"
          />
        </ae-field>
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Annuler</button>
        <button
          aeButton
          type="submit"
          form="ask"
          variant="primary"
          [disabled]="!moment() || !thing() || !title().trim()"
          [loading]="change.sending()"
        >
          {{ decides() ? 'Réserver' : 'Envoyer la demande' }}
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AskDrawer {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();
  protected readonly counted = counted;

  readonly today = input.required<string>();

  /** This person decides: what they ask is accepted at once */
  readonly decides = input(false);
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly heldOn = linkedSignal(() => this.today());
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly title = signal('');
  protected readonly problem = signal('');

  /** Null until the day and the hours are known */
  protected readonly free = signal<Free | null>(null);

  /** "roomId" or "equipmentId", then its identifier */
  protected readonly thing = signal('');

  private readonly hours = computed(() => {
    const [startMinute, endMinute] = [
      readTime(this.from()),
      readTime(this.to()),
    ];
    return startMinute === null || endMinute === null
      ? null
      : { startMinute, endMinute };
  });
  protected readonly isWrong = computed(() => {
    const hours = this.hours();
    return !!hours && hours.endMinute <= hours.startMinute;
  });
  protected readonly moment = computed(() => {
    const [day, hours] = [this.heldOn(), this.hours()];
    return day && hours && !this.isWrong() ? { day, ...hours } : null;
  });

  constructor() {
    effect((onCleanup) => {
      const query = this.moment();
      untracked(() => {
        this.free.set(null);
        this.thing.set('');
        this.problem.set('');
      });
      if (!query) return;
      const asked = this.api.call('bookings.free', { query }).subscribe({
        next: (free) => this.free.set(free),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
      onCleanup(() => asked.unsubscribe());
    });
  }

  protected save() {
    const moment = this.moment();
    const [kind, id] = this.thing().split(' ');
    if (!moment || !id) return;
    const { day, startMinute, endMinute } = moment;
    const body = {
      ...(kind === 'roomId' ? { roomId: id } : { equipmentId: id }),
      title: this.title().trim(),
      kind: 'booking' as const,
      startsOn: day,
      startMinute,
      endsOn: day,
      endMinute,
    };
    this.change.send(this.api.call('bookings.create', { body }), ({ state }) =>
      this.done.emit(
        state === 'accepted' ? 'C’est réservé.' : 'Demande envoyée.',
      ),
    );
  }
}
