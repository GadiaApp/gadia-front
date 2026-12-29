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
import { AeBanner, AeModal, AeSkeletonRows } from '@gadia/aether-ui';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';

import { OpenLesson } from '../timetable/lesson-texts';
import { RoomStep } from '../timetable/room-step';
import { DayLesson, placeOf, titleOf } from './day-texts';

/**
 * Finds a room for a lesson of the day, whose own one is closed or not known yet.
 */
@Component({
  selector: 'gadia-room-drawer',
  imports: [AeBanner, AeModal, AeSkeletonRows, RoomStep],
  template: `
    <ae-modal
      width="480px"
      placement="side"
      heading="Changer de salle"
      [description]="description()"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      @if (problem()) {
        <ae-banner tone="danger">{{ problem() }}</ae-banner>
      }
      @if (open(); as known) {
        <gadia-room-step
          [lesson]="known.lesson"
          [seenAt]="seenAt()"
          (done)="done.emit([$event.text, $event.left].join(' ').trim())"
        />
      } @else if (!problem()) {
        <ae-skeleton-rows />
      }
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomDrawer implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown = takeUntilDestroyed<OpenLesson>();

  readonly lesson = input.required<DayLesson>();
  readonly seenAt = input<string>();
  readonly done = output<string>();
  readonly closed = output<void>();

  /** Null until it is read */
  protected readonly open = signal<OpenLesson | null>(null);
  protected readonly problem = signal('');
  protected readonly description = computed(
    () => `${titleOf(this.lesson())}. ${placeOf(this.lesson())}`,
  );

  ngOnInit() {
    this.api
      .call('days.lesson', { params: { id: this.lesson().id } })
      .pipe(this.whileShown)
      .subscribe({
        next: (open) => this.open.set(open),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }
}
