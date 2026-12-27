import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { AeButton, AeFooter, AeSheet } from '@gadia/aether-ui';
import {
  AeAttendanceSwitch,
  AttendanceStatus,
} from '@gadia/aether-ui/attendance';

import { Pupil } from '@core/roll-call-content';
import { listedName } from '@shared/person-name';

import { writeMinute } from '../timetable/schedule';
import { Draft, notedOf, statusOf } from './roll-call-list';

/**
 * Asks once about the pupils who missed the lesson before: it is easy to leave them present
 * without looking.
 */
@Component({
  selector: 'gadia-check-sheet',
  imports: [AeAttendanceSwitch, AeButton, AeFooter, AeSheet],
  template: `
    <ae-sheet
      [heading]="heading()"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <ul class="flex flex-col">
        @for (one of pupils(); track one.id) {
          <li class="flex flex-wrap items-center gap-2 py-2">
            <div class="flex min-w-32 flex-1 flex-col">
              <strong class="ae-body">{{ nameOf(one) }}</strong>
              <span class="ae-small ae-muted">
                Manquait au cours de {{ writeMinute(one.absentSince!) }}.
              </span>
            </div>
            <ae-attendance-switch
              size="touch"
              [student]="nameOf(one)"
              [value]="statusOf(notedOf(one, draft()))"
              (valueChange)="changed.emit({ pupil: one, status: $event })"
            />
          </li>
        }
      </ul>
      <div aeFooter class="flex w-full flex-col gap-2">
        <button
          aeButton
          variant="primary"
          size="lg"
          block
          (click)="confirmed.emit()"
        >
          Terminer l’appel
        </button>
        <button aeButton variant="quiet" block (click)="closed.emit()">
          Revenir à la liste
        </button>
      </div>
    </ae-sheet>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CheckSheet {
  /** Those of the opening: a pupil who is no longer present stays in the list */
  readonly pupils = input.required<Pupil[]>();
  readonly draft = input.required<Draft>();
  readonly changed = output<{ pupil: Pupil; status: AttendanceStatus }>();
  readonly confirmed = output<void>();
  readonly closed = output<void>();

  protected readonly nameOf = listedName;
  protected readonly notedOf = notedOf;
  protected readonly statusOf = statusOf;
  protected readonly writeMinute = writeMinute;
  protected readonly heading = computed(() =>
    this.pupils().length > 1
      ? 'Ces élèves sont-ils là ?'
      : 'Cet élève est-il là ?',
  );
}
