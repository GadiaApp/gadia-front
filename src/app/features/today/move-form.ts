import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  OnInit,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeField,
  AeInput,
  AeSkeletonRows,
  isWideScreen,
} from '@gadia/aether-ui';
import { AeNotifyBlock } from '@gadia/aether-ui/timetable';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { counted } from '@shared/texts';

import { addDays, mondayOf } from '../timetable/schedule';
import { DayLesson, peopleOf, roomsOf, titleOf, tooLate } from './day-texts';
import { PlaceGrid } from './place-grid';
import { keyOf, Places, writeWhen } from './place-week';

type Room = Response<'days.rooms'>['rooms'][number];

/** How far a lesson can be moved, in days */
const AHEAD = 13;

/**
 * Moves a lesson, exchanges it with another one, or changes its room. The API only gives what is
 * possible: the person chooses.
 */
@Component({
  selector: 'gadia-move-form',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeField,
    AeInput,
    AeNotifyBlock,
    AeSkeletonRows,
    PlaceGrid,
  ],
  template: `
    <div class="flex flex-col gap-4">
      @if (problem() || change.problem(); as text) {
        <ae-banner tone="danger">
          {{ text }}
          <button aeActions aeButton size="sm" (click)="retry()">
            Réessayer
          </button>
        </ae-banner>
      }
      @if (found(); as known) {
        @if (isWide()) {
          <gadia-place-grid
            [lesson]="lesson()"
            [found]="known"
            [until]="until()"
            [(target)]="target"
          />
        }
        <ae-field
          label="Déplacer ce cours"
          [help]="
            known.places.length || known.exchanges.length
              ? 'La classe et le professeur sont libres à ces heures.'
              : 'Aucune heure ne convient dans les deux prochaines semaines.'
          "
        >
          <select #where aeInput (change)="target.set(where.value)">
            <option value="">Garder la même heure</option>
            @if (known.places.length) {
              <optgroup label="Heures libres">
                @for (place of known.places; track keyOf(place)) {
                  <option
                    [value]="keyOf(place)"
                    [selected]="keyOf(place) === target()"
                  >
                    {{ writeWhen(place.day, place.startMinute)
                    }}{{ place.isRoomFree ? '' : ', autre salle à choisir'
                    }}{{
                      place.crossesRecess ? ', traverse la récréation' : ''
                    }}
                  </option>
                }
              </optgroup>
            }
            @if (known.exchanges.length) {
              <optgroup label="Échanger avec un autre cours">
                @for (other of known.exchanges; track other.id) {
                  <option [value]="other.id" [selected]="other.id === target()">
                    {{ writeWhen(other.date, other.startMinute) }},
                    {{ titleOf(other) }}
                  </option>
                }
              </optgroup>
            }
          </select>
        </ae-field>
        @if (!exchange() && (!onlyMoves() || place())) {
          <ae-field
            label="Changer de salle"
            help="Salles libres à cette heure."
          >
            <select #which aeInput (change)="roomId.set(which.value)">
              <option value="" [selected]="!roomId()">
                {{
                  canKeepRoom()
                    ? 'Garder : ' + roomsOf(lesson())
                    : 'Choisissez une salle'
                }}
              </option>
              @for (group of rooms(); track group.label) {
                <optgroup [label]="group.label">
                  @for (room of group.rooms; track room.id) {
                    <option [value]="room.id" [selected]="room.id === roomId()">
                      {{ describeRoom(room) }}
                    </option>
                  }
                </optgroup>
              }
            </select>
          </ae-field>
        }
        <ae-notify-block
          [people]="people()"
          [seenAt]="seenAt()"
          [(urgent)]="isUrgent"
        />
        @if (isLate()) {
          <ae-banner tone="warning">
            Les familles verront ce changement après le début du cours.
          </ae-banner>
        }
      } @else if (!problem()) {
        <ae-skeleton-rows />
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MoveForm implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown = takeUntilDestroyed<Places>();
  readonly change = injectChange();
  protected readonly isWide = isWideScreen();
  protected readonly keyOf = keyOf;
  protected readonly writeWhen = writeWhen;
  protected readonly titleOf = titleOf;
  protected readonly roomsOf = roomsOf;

  readonly lesson = input.required<DayLesson>();
  readonly shownAt = input<string | null>(null);
  readonly seenAt = input<string>();
  readonly done = output<string>();

  /** The lesson may have changed since the page was read */
  readonly retried = output<void>();

  /** The room has a place of its own: it is only asked here when it has to change too */
  readonly onlyMoves = input(false, { transform: booleanAttribute });

  /** Null until the first answer */
  protected readonly found = signal<Places | null>(null);
  protected readonly problem = signal('');
  protected readonly isUrgent = signal(false);

  protected readonly until = computed(() => addDays(this.lesson().date, AHEAD));

  /** A free hour or another lesson. Empty for the same hour. */
  protected readonly target = signal('');
  protected readonly roomId = signal('');
  private readonly freeRooms = signal<Room[]>([]);

  protected readonly place = computed(() =>
    this.found()?.places.find((one) => keyOf(one) === this.target()),
  );
  protected readonly exchange = computed(() =>
    this.found()?.exchanges.find(({ id }) => id === this.target()),
  );
  protected readonly canKeepRoom = computed(
    () => this.place()?.isRoomFree ?? true,
  );
  readonly isReady = computed(
    () =>
      !!this.exchange() ||
      !!this.roomId() ||
      (!!this.place() && this.canKeepRoom()),
  );
  protected readonly rooms = computed(() => {
    const own = new Set(this.lesson().rooms.map(({ id }) => id));
    const { pupilCount } = this.lesson();
    const free = this.freeRooms().filter(({ id }) => !own.has(id));
    const isSmall = ({ capacity }: Room) =>
      capacity !== null && capacity < pupilCount;
    return [
      {
        label: 'Assez grandes',
        rooms: free.filter((room) => !isSmall(room)),
      },
      { label: 'Trop petites', rooms: free.filter(isSmall) },
    ].filter(({ rooms }) => rooms.length);
  });
  protected readonly people = computed(() => {
    const pupils = peopleOf([this.lesson()]);
    return this.exchange()
      ? `${pupils}, et les personnes de l’autre cours`
      : pupils;
  });

  /** Families look for the lesson where it was, and where it goes */
  protected readonly isLate = computed(() => {
    const [lesson, place, other] = [
      this.lesson(),
      this.place(),
      this.exchange(),
    ];
    const moments = [
      lesson,
      ...(place ? [{ date: place.day, startMinute: place.startMinute }] : []),
      ...(other ? [other] : []),
    ];
    return (
      !this.isUrgent() && moments.some((one) => tooLate(one, this.shownAt()))
    );
  });

  constructor() {
    effect((onCleanup) => {
      const { id, date, startMinute } = this.lesson();
      const place = this.place();
      const query = place
        ? { day: place.day, startMinute: place.startMinute }
        : { day: date, startMinute };
      untracked(() => {
        this.roomId.set('');
        this.freeRooms.set([]);
      });
      const asked = this.api
        .call('days.rooms', { params: { id }, query })
        .subscribe({
          next: ({ rooms }) => this.freeRooms.set(rooms),
          error: (failure: ApiFailure) =>
            this.problem.set(describeFailure(failure)),
        });
      onCleanup(() => asked.unsubscribe());
    });
  }

  ngOnInit() {
    this.load();
  }

  protected retry() {
    this.retried.emit();
    this.load();
  }

  private load() {
    const { id, date } = this.lesson();
    this.problem.set('');
    this.change.problem.set('');
    this.api
      .call('days.places', {
        params: { id },
        query: { from: mondayOf(date), to: this.until() },
      })
      .pipe(this.whileShown)
      .subscribe({
        next: (found) => this.found.set(found),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected describeRoom = ({ name, capacity }: Room) =>
    capacity ? `${name}, ${counted(capacity, 'place')}` : name;

  save() {
    const { id, version } = this.lesson();
    const params = { id };
    const known = { version, isUrgent: this.isUrgent() };
    const [other, place] = [this.exchange(), this.place()];
    const roomIds = this.roomId() ? [this.roomId()] : null;
    if (other) {
      const body = {
        ...known,
        other: { id: other.id, version: other.version },
      };
      this.change.send(
        this.api.call('day_changes.exchange', { params, body }),
        () => this.done.emit(`échangé avec ${titleOf(other)}`),
      );
      return;
    }
    if (place) {
      const { day, startMinute } = place;
      const body = { ...known, day, startMinute, roomIds };
      this.change.send(
        this.api.call('day_changes.move', { params, body }),
        () =>
          this.done.emit(
            `déplacé au ${writeWhen(day, startMinute).toLowerCase()}`,
          ),
      );
      return;
    }
    if (!roomIds) return;
    const room = this.freeRooms().find((one) => one.id === this.roomId());
    this.change.send(
      this.api.call('day_changes.change_rooms', {
        params,
        body: { ...known, roomIds },
      }),
      () => this.done.emit(`salle ${room?.name}`),
    );
  }
}
