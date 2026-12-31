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
import {
  describeSkipped,
  FreeRoom,
  missingSeats,
  OpenLesson,
  sortRooms,
  StepResult,
} from './lesson-texts';
import { UntilField } from './until-field';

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
    UntilField,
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
      @if (keptRoom(); as kept) {
        <ae-banner tone="info" [heading]="kept.name + ' est réservée'">
          Personne ne le sait encore : le cours affiche « Salle à confirmer ».
          <button
            aeActions
            aeButton
            size="sm"
            [loading]="change.sending()"
            (click)="confirmKept()"
          >
            Confirmer {{ kept.name }}
          </button>
        </ae-banner>
      }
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
        @if (!lesson().isExtra) {
          <gadia-until-field [from]="lesson().date" [(until)]="until" />
        }
        @if (lesson().isRoomOpen) {
          <p class="ae-ui ae-muted">
            La salle s’affiche tout de suite, sans alerte : l’emploi du temps
            n’en donnait aucune.
          </p>
        } @else {
          <ae-notify-block
            [people]="peopleOf([lesson()])"
            [seenAt]="seenAt()"
            [(urgent)]="isUrgent"
          />
        }
        <button
          aeButton
          variant="primary"
          class="self-start"
          [disabled]="!room() || !isDated()"
          [loading]="change.sending()"
          (click)="save()"
        >
          {{ action() }}
        </button>
      } @else {
        <ae-banner
          tone="warning"
          [heading]="
            keptRoom() ? 'Aucune autre salle libre' : 'Aucune salle libre'
          "
        >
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
      @if (!lesson().isRoomPending) {
        <div class="flex flex-col items-start gap-2">
          <p class="ae-ui ae-muted">
            Vous ne savez pas encore où ? Le cours affichera « Salle à confirmer
            », et restera dans « Aujourd’hui ».
          </p>
          <button
            aeButton
            size="sm"
            [loading]="change.sending()"
            (click)="leavePending()"
          >
            Salle à confirmer
          </button>
        </div>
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
  readonly done = output<StepResult>();
  readonly moved = output<void>();

  /** Null until the first answer */
  protected readonly rooms = signal<FreeRoom[] | null>(null);
  protected readonly problem = signal('');
  protected readonly roomId = signal<string | null>(null);
  protected readonly isUrgent = signal(false);
  protected readonly until = signal<string | undefined>(undefined);
  protected readonly isDated = computed(() => {
    const until = this.until();
    return until === undefined || until >= this.lesson().date;
  });

  /** A room that nobody is told about yet */
  protected readonly keptRoom = computed(() => {
    const { isRoomPending, keptRooms } = this.lesson();
    return isRoomPending ? keptRooms.at(0) : undefined;
  });
  private pending = Subscription.EMPTY;

  protected readonly room = computed(() =>
    this.rooms()?.find(({ id }) => id === this.roomId()),
  );
  protected readonly missing = computed(() =>
    missingSeats(this.room(), this.lesson().pupilCount),
  );
  protected readonly action = computed(() => {
    if (this.missing()) return 'Choisir quand même cette salle';
    return this.lesson().isRoomOpen
      ? 'Enregistrer la salle'
      : 'Changer de salle';
  });
  protected readonly groups = computed(() => {
    const { keptRooms: own, pupilCount } = this.lesson();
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
    this.send([room.id], false, `Le cours a lieu en ${room.name}.`);
  }

  protected confirmKept() {
    const ids = this.lesson().keptRooms.map(({ id }) => id);
    this.send(ids, false, `Le cours a lieu en ${this.keptRoom()!.name}.`);
  }

  protected leavePending() {
    this.send([], true, 'La salle est à confirmer.');
  }

  private send(roomIds: string[], isPending: boolean, text: string) {
    const { id, version } = this.lesson();
    const body = {
      version,
      isUrgent: this.isUrgent(),
      roomIds,
      isPending,
      until: this.until(),
    };
    this.change.send(
      this.api.call('day_changes.change_rooms', { params: { id }, body }),
      ({ skipped }) =>
        this.done.emit({ text, left: describeSkipped(skipped, 'sa salle') }),
    );
  }
}
