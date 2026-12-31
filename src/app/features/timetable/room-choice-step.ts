import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeChoiceList,
  AeSkeletonRows,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { counted } from '@shared/texts';

import { describeSkipped, StepResult } from './lesson-texts';
import { Lesson } from './schedule';
import { UntilField } from './until-field';

type Choice = Response<'room_choices.show'>;

/**
 * Says in which room a lesson takes place, when the timetable only gives a type of room, or keeps
 * one to confirm. Its teacher chooses alone, for this lesson or until a day. Nobody is told of a
 * change: they knew of no room before.
 */
@Component({
  selector: 'gadia-room-choice-step',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeChoiceList,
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
    @if (known(); as found) {
      @if (kept(); as room) {
        <ae-banner tone="info" [heading]="'Réservé pour ce cours : ' + room">
          Confirmez, ou prenez une autre salle libre. Tant que rien n’est
          enregistré, le cours affiche « Salle à confirmer ».
        </ae-banner>
      }
      <p class="ae-ui">
        Voici les salles libres à cette heure, du type «&nbsp;{{
          found.roomType
        }}&nbsp;».
      </p>
      @if (options().length) {
        <ae-choice-list
          label="Salles libres"
          [options]="options()"
          [(value)]="roomId"
        />
      } @else {
        <ae-banner tone="warning" heading="Aucune salle libre">
          Toutes les salles de ce type sont prises à cette heure.
        </ae-banner>
      }
      @if (options().length || found.roomId) {
        <gadia-until-field
          label="Pour combien de temps"
          [from]="lesson().date"
          [(until)]="until"
        />
        <p class="ae-ui ae-muted">
          Les élèves, leurs responsables et les écrans de l’établissement voient
          la salle tout de suite. Personne ne reçoit d’alerte.
        </p>
        <div class="flex flex-wrap gap-2">
          <button
            aeButton
            variant="primary"
            [disabled]="!canSave()"
            [loading]="change.sending()"
            (click)="save(roomId())"
          >
            {{ keepsKept() ? 'Confirmer la salle' : 'Enregistrer la salle' }}
          </button>
          @if (found.roomId) {
            <button
              aeButton
              [disabled]="change.sending() || !isDated()"
              (click)="save(null)"
            >
              Rendre la salle
            </button>
          }
        </div>
      }
    } @else if (!problem()) {
      <ae-skeleton-rows />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
})
export class RoomChoiceStep implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown = takeUntilDestroyed<Choice>();
  protected readonly change = injectChange();

  readonly lesson = input.required<Lesson>();
  readonly done = output<StepResult>();

  /** Null until it is read */
  protected readonly known = signal<Choice | null>(null);
  protected readonly problem = signal('');
  protected readonly roomId = signal<string | null>(null);
  protected readonly until = signal<string | undefined>(undefined);

  protected readonly options = computed(() =>
    (this.known()?.rooms ?? []).map(({ id, name, capacity }) => ({
      value: id,
      label: name,
      aside: capacity ? counted(capacity, 'place') : undefined,
    })),
  );
  /** The room that the timetable keeps, until the teacher confirms it or takes another one */
  protected readonly kept = computed(() => {
    const id = this.known()?.keptRoomId;
    return this.known()?.rooms.find((room) => room.id === id)?.name;
  });
  protected readonly keepsKept = computed(
    () => !!this.kept() && this.roomId() === this.known()?.keptRoomId,
  );
  protected readonly isDated = computed(() => {
    const until = this.until();
    return until === undefined || until >= this.lesson().date;
  });

  /** The same room again is only worth saving for the next weeks */
  protected readonly canSave = computed(
    () =>
      this.roomId() !== null &&
      this.isDated() &&
      (this.roomId() !== this.known()?.roomId || !!this.until()),
  );

  ngOnInit() {
    this.load();
  }

  protected load() {
    this.problem.set('');
    this.change.problem.set('');
    this.api
      .call('room_choices.show', { params: { id: this.lesson().id } })
      .pipe(this.whileShown)
      .subscribe({
        next: (known) => {
          this.known.set(known);
          this.roomId.set(known.roomId ?? known.keptRoomId);
        },
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected save(roomId: string | null) {
    const name = this.known()!.rooms.find(({ id }) => id === roomId)?.name;
    const params = { id: this.lesson().id };
    const body = {
      version: this.known()!.version,
      roomId,
      until: this.until(),
    };
    this.change.send(
      this.api.call('room_choices.update', { params, body }),
      ({ skipped }) =>
        this.done.emit({
          text: name
            ? `Le cours a lieu ici : ${name}.`
            : 'Vous avez rendu la salle.',
          left: describeSkipped(skipped),
        }),
    );
  }
}
