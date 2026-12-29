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
  AeRadioGroup,
  AeSkeletonRows,
} from '@gadia/aether-ui';
import { AeNotifyBlock } from '@gadia/aether-ui/timetable';
import { Subscription } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { nameOf } from '@shared/person-name';
import { listed } from '@shared/texts';

import { groupsOf, titleOf } from '../today/day-texts';
import { OpenLesson, StepResult } from './lesson-texts';

type Neighbour = Response<'days.neighbours'>['lessons'][number];

/**
 * Brings the pupils of another lesson of the same hour to this one. Their own lesson is cancelled,
 * and comes back with the usual one.
 */
@Component({
  selector: 'gadia-join-step',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeNotifyBlock,
    AeRadioGroup,
    AeSkeletonRows,
  ],
  template: `
    @if (problem() || change.problem(); as text) {
      <ae-banner tone="danger">
        {{ text }}
        <button aeActions aeButton size="sm" (click)="load()">Réessayer</button>
      </ae-banner>
    }
    @if (lessons(); as known) {
      @if (known.length) {
        <p class="ae-ui">
          Choisissez le cours dont les élèves viennent ici. Il sera annulé pour
          ce jour-là, et son professeur sera libre.
        </p>
        <ae-radio-group
          label="Cours à la même heure"
          [options]="options()"
          [(value)]="chosenId"
        />
        @if (chosen(); as other) {
          <ae-banner tone="info" heading="Vérifiez la salle">
            {{ groupsOf(lesson()) }} et {{ groupsOf(other) }} seront ensemble.
            Changez de salle ensuite si celle-ci est trop petite.
          </ae-banner>
          <ae-notify-block
            people="les élèves des deux cours et leurs responsables"
            [seenAt]="seenAt()"
            [(urgent)]="isUrgent"
          />
        }
        <button
          aeButton
          variant="primary"
          class="self-start"
          [disabled]="!chosen()"
          [loading]="change.sending()"
          (click)="save()"
        >
          Réunir les deux cours
        </button>
      } @else {
        <ae-banner tone="info" heading="Aucun autre cours à cette heure">
          Il n’y a personne à réunir avec ces élèves.
        </ae-banner>
      }
    } @else if (!problem()) {
      <ae-skeleton-rows />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
})
export class JoinStep {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();
  protected readonly groupsOf = groupsOf;

  readonly lesson = input.required<OpenLesson['lesson']>();
  readonly seenAt = input<string>();
  readonly done = output<StepResult>();

  /** Null until the first answer */
  protected readonly lessons = signal<Neighbour[] | null>(null);
  protected readonly problem = signal('');
  protected readonly chosenId = signal<string | null>(null);
  protected readonly isUrgent = signal(false);
  private pending = Subscription.EMPTY;

  protected readonly options = computed(() =>
    (this.lessons() ?? []).map((one) => ({
      value: one.id,
      label: titleOf(one),
      hint: listed([
        ...one.teachers.map(nameOf),
        ...one.rooms.map(({ name }) => name),
      ]),
    })),
  );
  protected readonly chosen = computed(() =>
    this.lessons()?.find(({ id }) => id === this.chosenId()),
  );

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
      .call('days.neighbours', { params: { id } })
      .subscribe({
        next: ({ lessons }) => this.lessons.set(lessons),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected save() {
    const other = this.chosen();
    if (!other) return;
    const { id, version } = this.lesson();
    const body = {
      version,
      isUrgent: this.isUrgent(),
      other: { id: other.id, version: other.version },
    };
    this.change.send(
      this.api.call('day_changes.join', { params: { id }, body }),
      () =>
        this.done.emit({
          text: `${groupsOf(this.lesson())} et ${groupsOf(other)} sont ensemble.`,
          left: '',
        }),
    );
  }
}
