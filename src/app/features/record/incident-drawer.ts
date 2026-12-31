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
import {
  AeBanner,
  AeButton,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { today } from '@shared/dates';

import { readTime, writeTime } from '../hours/week-plan';
import { momentOf } from '../timetable/schedule';
import { InvolvedPeople, Involved } from './involved-people';
import { Kind, Pupil } from './record-texts';

/** Lesson that a report starts from */
export interface FromLesson {
  id: string;
  room?: string;
}

/**
 * Tells the school life what happened. A family never reads any of it.
 */
@Component({
  selector: 'gadia-incident-drawer',
  imports: [
    AeBanner,
    AeButton,
    AeField,
    AeFooter,
    AeInput,
    AeModal,
    InvolvedPeople,
  ],
  template: `
    <ae-modal
      width="520px"
      placement="side"
      heading="Signaler un incident"
      description="La vie scolaire et la direction le liront. Les familles, jamais."
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="incident"
        class="flex flex-col gap-5"
        (submit)="$event.preventDefault(); save()"
      >
        @if (problem() || change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <gadia-involved-people [(people)]="people" />
        <ae-field label="Type d’incident">
          <select #kind aeInput required (change)="kindId.set(kind.value)">
            <option value="" [selected]="!kindId()">Choisissez</option>
            @for (one of kinds(); track one.id) {
              <option [value]="one.id" [selected]="one.id === kindId()">
                {{ one.name }}
              </option>
            }
          </select>
        </ae-field>
        <div class="grid grid-cols-2 gap-3">
          <ae-field label="Jour">
            <input
              #on
              aeInput
              required
              type="date"
              [max]="lastDay"
              [value]="day()"
              (input)="day.set(on.value)"
            />
          </ae-field>
          <ae-field label="Heure, facultative">
            <input
              #at
              aeInput
              type="time"
              [value]="time()"
              (input)="time.set(at.value)"
            />
          </ae-field>
        </div>
        <ae-field label="Lieu, facultatif">
          <input
            #where
            aeInput
            autocomplete="off"
            maxlength="100"
            [value]="place()"
            (input)="place.set(where.value)"
          />
        </ae-field>
        <ae-field
          label="Ce qui s’est passé"
          help="Écrivez des faits, sans jugement : un élève majeur ou une famille peut demander à lire ce qui les concerne."
        >
          <textarea
            #what
            aeInput
            required
            rows="5"
            maxlength="3000"
            [value]="facts()"
            (input)="facts.set(what.value)"
          ></textarea>
        </ae-field>
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          type="submit"
          form="incident"
          variant="primary"
          [disabled]="!body()"
          [loading]="change.sending()"
        >
          Signaler
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IncidentDrawer implements OnInit {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();

  readonly pupil = input<Pupil | null>(null);
  readonly lesson = input<FromLesson>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly lastDay = today();
  protected readonly kinds = signal<Kind[]>([]);
  protected readonly problem = signal('');
  protected readonly people = linkedSignal<Involved[]>(() => {
    const pupil = this.pupil();
    return pupil ? [{ pupil, part: 'author' }] : [];
  });
  protected readonly kindId = signal('');
  protected readonly day = signal(today());
  protected readonly time = signal(writeTime(momentOf(new Date()).minute));
  protected readonly place = linkedSignal(() => this.lesson()?.room ?? '');
  protected readonly facts = signal('');

  /** Null while something is missing */
  protected readonly body = computed(() => {
    const [kindId, happenedOn, facts] = [
      this.kindId(),
      this.day(),
      this.facts().trim(),
    ];
    if (!kindId || !happenedOn || !facts) return null;
    return {
      kindId,
      happenedOn,
      facts,
      minute: readTime(this.time()),
      place: this.place().trim() || null,
      people: this.people().map(({ pupil, part }) => ({
        pupilId: pupil.id,
        part,
      })),
      occurrenceId: this.lesson()?.id ?? null,
    };
  });

  ngOnInit() {
    this.api.call('incidents.settings').subscribe({
      next: ({ kinds }) =>
        this.kinds.set(kinds.filter(({ isWithdrawn }) => !isWithdrawn)),
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected save() {
    const body = this.body();
    if (!body) return;
    this.change.send(this.api.call('incidents.report', { body }), () =>
      this.done.emit('Incident signalé à la vie scolaire.'),
    );
  }
}
