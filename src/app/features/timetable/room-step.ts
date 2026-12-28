import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeChoiceList,
  AeSkeletonRows,
} from '@gadia/aether-ui';
import { AeNotifyBlock } from '@gadia/aether-ui/timetable';
import { Subscription } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { counted } from '@shared/texts';

import { peopleOf } from '../today/day-texts';
import { FreeRoom, missingSeats, OpenLesson, sortRooms } from './lesson-texts';

/**
 * Chooses a free room for one lesson. A room that is too small can be chosen, once the person has
 * read what is missing.
 */
@Component({
  selector: 'gadia-room-step',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeChoiceList,
    AeNotifyBlock,
    AeSkeletonRows,
  ],
  template: `
    @if (problem() || change.problem(); as text) {
      <ae-banner tone="danger">
        {{ text }}
        <button aeActions aeButton size="sm" (click)="load()">Réessayer</button>
      </ae-banner>
    }
    @if (rooms(); as known) {
      <p class="ae-ui">
        {{ counted(lesson().pupilCount, 'élève') }} dans ce cours. Voici les
        salles libres à cette heure.
      </p>
      @if (groups().length) {
        @for (group of groups(); track group.label) {
          <section class="flex flex-col gap-2">
            <h4 class="ae-ui ae-strong">{{ group.label }}</h4>
            <ae-choice-list
              [label]="group.label"
              [options]="group.options"
              [(value)]="roomId"
            />
          </section>
        }
        @if (missing()) {
          <ae-banner
            tone="warning"
            [heading]="room()!.name + ' est trop petite'"
          >
            {{ missing() }}
          </ae-banner>
        }
        <ae-notify-block
          [people]="peopleOf([lesson()])"
          [seenAt]="seenAt()"
          [(urgent)]="isUrgent"
        />
        <button
          aeButton
          variant="primary"
          class="self-start"
          [disabled]="!room()"
          [loading]="change.sending()"
          (click)="save()"
        >
          {{
            missing() ? 'Choisir quand même cette salle' : 'Changer de salle'
          }}
        </button>
      } @else {
        <ae-banner tone="warning" heading="Aucune salle libre">
          Toutes les salles sont prises, même les petites.
          @if (canMove()) {
            Vous pouvez déplacer le cours à une autre heure.
          }
          @if (canMove()) {
            <button aeActions aeButton size="sm" (click)="moved.emit()">
              Déplacer ce cours
            </button>
          }
        </ae-banner>
      }
    } @else if (!problem()) {
      <ae-skeleton-rows />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
})
export class RoomStep {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();
  protected readonly counted = counted;
  protected readonly peopleOf = peopleOf;

  readonly lesson = input.required<OpenLesson['lesson']>();
  readonly seenAt = input<string>();
  readonly canMove = input(false);
  readonly done = output<string>();
  readonly moved = output<void>();

  /** Null until the first answer */
  protected readonly rooms = signal<FreeRoom[] | null>(null);
  protected readonly problem = signal('');
  protected readonly roomId = signal<string | null>(null);
  protected readonly isUrgent = signal(false);
  private pending = Subscription.EMPTY;

  protected readonly room = computed(() =>
    this.rooms()?.find(({ id }) => id === this.roomId()),
  );
  protected readonly missing = computed(() =>
    missingSeats(this.room(), this.lesson().pupilCount),
  );
  protected readonly groups = computed(() => {
    const { rooms: own, pupilCount } = this.lesson();
    const others = (this.rooms() ?? []).filter(
      ({ id }) => !own.some((room) => room.id === id),
    );
    return sortRooms(others, pupilCount).map(({ label, rooms }) => ({
      label,
      options: rooms.map(({ id, name, capacity }) => ({
        value: id,
        label: name,
        aside: capacity ? counted(capacity, 'place') : 'Places inconnues',
      })),
    }));
  });

  constructor() {
    effect((onCleanup) => {
      this.lesson();
      untracked(() => this.load());
      onCleanup(() => this.pending.unsubscribe());
    });
  }

  protected load() {
    const { id } = this.lesson();
    this.pending.unsubscribe();
    this.problem.set('');
    this.change.problem.set('');
    this.pending = this.api
      .call('days.rooms', { params: { id }, query: {} })
      .subscribe({
        next: ({ rooms }) => this.rooms.set(rooms),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected save() {
    const room = this.room();
    if (!room) return;
    const { id, version } = this.lesson();
    const body = { version, isUrgent: this.isUrgent(), roomIds: [room.id] };
    this.change.send(
      this.api.call('day_changes.change_rooms', { params: { id }, body }),
      () => this.done.emit(`Le cours a lieu en ${room.name}.`),
    );
  }
}
