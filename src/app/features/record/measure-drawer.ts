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
  AeCheckbox,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
  AeRadioGroup,
} from '@gadia/aether-ui';
import { forkJoin } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure, Response } from '@core/api-client';
import type { Api } from '@core/api.types';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { today } from '@shared/dates';
import { listedName, nameOf } from '@shared/person-name';
import { ofName } from '@shared/texts';

import { readTime, writeTime } from '../hours/week-plan';
import { PupilChooser } from './pupil-chooser';
import {
  isPunishment,
  isSuspendable,
  isTemporaryExclusion,
  Measure,
  MEASURE_NAMES,
  MeasureType,
  Publication,
  PUBLICATIONS,
  Pupil,
  typesOf,
} from './record-texts';

type Input<Name extends 'measures.prepare' | 'measures.punish'> =
  Api[Name]['body'];
type Room = Response<'rooms.index'>[number];
type Teacher = Response<'schedules.choices'>['teachers'][number];

type Prepared = Input<'measures.prepare'>;
type Punished = Input<'measures.punish'>;

const TASKS: Partial<Record<MeasureType, string>> = {
  work: 'Travail à faire',
  detention: 'Travail à faire, facultatif',
  apology: 'Ce qui est demandé, facultatif',
  community_service: 'Ce que l’élève fera',
};

/**
 * Gives a punishment, prepares a sanction, or corrects one. The fields follow the type.
 */
@Component({
  selector: 'gadia-measure-drawer',
  imports: [
    AeBanner,
    AeButton,
    AeCheckbox,
    AeField,
    AeFooter,
    AeInput,
    AeModal,
    AeRadioGroup,
    PupilChooser,
  ],
  template: `
    <ae-modal
      width="520px"
      placement="side"
      [heading]="heading()"
      [description]="description()"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="measure"
        class="flex flex-col gap-5"
        (submit)="$event.preventDefault(); save()"
      >
        @if (problem() || change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <gadia-pupil-chooser
          [(pupil)]="chosen"
          [fixed]="!!measure() || !!pupil()"
        />
        <ae-field [label]="isDecision() ? 'Mesure' : 'Punition'">
          <select
            #kind
            aeInput
            [disabled]="isGiven() && isDecision()"
            (change)="choose(kind.value)"
          >
            @for (one of types(); track one) {
              <option [value]="one" [selected]="one === type()">
                {{ names[one] }}
              </option>
            }
          </select>
        </ae-field>
        <ae-field
          label="Motif"
          help="La famille lit ce texte. Ne nommez aucun autre élève."
        >
          <textarea
            #why
            aeInput
            required
            rows="3"
            maxlength="1000"
            [value]="reason()"
            (input)="reason.set(why.value)"
          ></textarea>
        </ae-field>
        @if (taskLabel(); as label) {
          <ae-field [label]="label">
            <textarea
              #toDo
              aeInput
              rows="2"
              maxlength="1000"
              [value]="task()"
              (input)="task.set(toDo.value)"
            ></textarea>
          </ae-field>
        }
        @if (type() === 'detention') {
          <ae-field label="Jour">
            <input
              #on
              aeInput
              required
              type="date"
              [value]="from()"
              (input)="from.set(on.value)"
            />
          </ae-field>
          <div class="grid grid-cols-2 gap-3">
            <ae-field label="De">
              <input
                #begin
                aeInput
                required
                type="time"
                [value]="start()"
                (input)="start.set(begin.value)"
              />
            </ae-field>
            <ae-field
              label="À"
              [error]="
                start() && end() && end() <= start()
                  ? 'La fin vient après le début.'
                  : undefined
              "
            >
              <input
                #finish
                aeInput
                required
                type="time"
                [value]="end()"
                (input)="end.set(finish.value)"
              />
            </ae-field>
          </div>
          <ae-field label="Salle, facultative">
            <select #place aeInput (change)="roomId.set(place.value)">
              <option value="" [selected]="!roomId()">
                Pas encore choisie
              </option>
              @for (one of rooms(); track one.id) {
                <option [value]="one.id" [selected]="one.id === roomId()">
                  {{ one.name }}
                </option>
              }
            </select>
          </ae-field>
          <ae-field label="Qui surveille">
            <select #who aeInput (change)="supervisorId.set(who.value)">
              <option value="" [selected]="!supervisorId()">
                La vie scolaire
              </option>
              @for (one of watchers(); track one.id) {
                <option [value]="one.id" [selected]="one.id === supervisorId()">
                  {{ listedName(one) }}
                </option>
              }
            </select>
          </ae-field>
        }
        @if (type() === 'community_service') {
          <ae-field label="Durée, en heures" help="20 heures au plus.">
            <input
              #count
              aeInput
              required
              type="number"
              min="1"
              max="20"
              [value]="hours()"
              (input)="hours.set(count.value)"
            />
          </ae-field>
        }
        @if (canSuspend()) {
          <ae-checkbox
            label="Avec sursis"
            hint="La sanction est notée, mais n’est exécutée qu’en cas de nouveau manquement."
            [(value)]="isSuspended"
          />
          @if (isSuspended()) {
            <ae-field label="Sursis jusqu’au">
              <input
                #until
                aeInput
                required
                type="date"
                [min]="tomorrowOn"
                [value]="suspendedUntil()"
                (input)="suspendedUntil.set(until.value)"
              />
            </ae-field>
          }
        }
        @if (hasDays()) {
          <div class="grid grid-cols-2 gap-3">
            <ae-field label="Premier jour">
              <input
                #first
                aeInput
                required
                type="date"
                [value]="from()"
                (input)="from.set(first.value)"
              />
            </ae-field>
            <ae-field
              label="Dernier jour"
              [error]="
                from() && to() && to() < from()
                  ? 'Le dernier jour vient après le premier.'
                  : undefined
              "
            >
              <input
                #last
                aeInput
                required
                type="date"
                [min]="from()"
                [value]="to()"
                (input)="to.set(last.value)"
              />
            </ae-field>
          </div>
          @if (type() !== 'community_service') {
            <p class="ae-small ae-muted">
              @if (type() !== 'access_ban') {
                Huit jours au plus.
              }
              @if (type() !== 'class_exclusion') {
                L’élève sera déjà noté absent dans les appels de ces jours.
              }
            </p>
          }
        }
        @if (isDecision() && type() !== 'access_ban') {
          <ae-field
            label="Élève entendu le"
            help="Avant la décision, l’élève et sa famille peuvent se défendre."
          >
            <input
              #heard
              aeInput
              type="date"
              [required]="isGiven()"
              [max]="todayOn"
              [value]="heardOn()"
              (input)="heardOn.set(heard.value)"
            />
          </ae-field>
        }
        @if (canPublish()) {
          <div class="flex flex-col gap-2">
            <p class="ae-label" aria-hidden="true">La famille le lira</p>
            <ae-radio-group
              label="La famille le lira"
              [options]="publications"
              [(value)]="publication"
            />
          </div>
        }
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          type="submit"
          form="measure"
          variant="primary"
          [disabled]="!body()"
          [loading]="change.sending()"
        >
          {{ verb() }}
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeasureDrawer {
  private readonly api = inject(ApiClient);
  private readonly abilities = inject(Abilities);
  protected readonly change = injectChange();
  protected readonly names = MEASURE_NAMES;
  protected readonly publications = PUBLICATIONS;
  protected readonly listedName = listedName;
  protected readonly todayOn = today();
  protected readonly tomorrowOn = new Date(
    Date.now() + 86_400_000,
  ).toLocaleDateString('sv');

  /** The one to correct. Missing for a new one. */
  readonly measure = input<Measure>();

  /** A sanction, or a measure to keep a pupil out, that the management decides */
  readonly decision = input(false);
  readonly pupil = input<Pupil | null>(null);
  readonly incidentId = input<string>();
  readonly lessonId = input<string>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly chosen = linkedSignal<Pupil | null>(
    () => this.measure()?.pupil ?? this.pupil(),
  );
  protected readonly isDecision = computed(() => {
    const measure = this.measure();
    return measure ? !isPunishment(measure.type) : this.decision();
  });
  protected readonly isGiven = computed(
    () => this.measure()?.state === 'given',
  );
  protected readonly types = computed(() => typesOf(this.isDecision()));
  protected readonly type = linkedSignal<MeasureType>(
    () => this.measure()?.type ?? this.types()[0],
  );
  protected readonly reason = linkedSignal(() => this.measure()?.reason ?? '');
  protected readonly task = linkedSignal(() => this.measure()?.task ?? '');
  protected readonly from = linkedSignal(() => this.measure()?.startsOn ?? '');
  protected readonly to = linkedSignal(() => this.measure()?.endsOn ?? '');
  protected readonly start = linkedSignal(() =>
    writeHour(this.measure()?.startMinute),
  );
  protected readonly end = linkedSignal(() =>
    writeHour(this.measure()?.endMinute),
  );
  protected readonly roomId = linkedSignal(
    () => this.measure()?.room?.id ?? '',
  );
  protected readonly supervisorId = linkedSignal(
    () => this.measure()?.supervisor?.id ?? '',
  );
  protected readonly hours = linkedSignal(() =>
    String(this.measure()?.hours ?? ''),
  );
  protected readonly heardOn = linkedSignal(
    () => this.measure()?.heardOn ?? '',
  );
  protected readonly suspendedUntil = linkedSignal(
    () => this.measure()?.suspendedUntil ?? '',
  );
  protected readonly isSuspended = linkedSignal(
    () => !!this.measure()?.suspendedUntil,
  );
  protected readonly publication = signal<Publication | null>('usual');
  protected readonly rooms = signal<Room[]>([]);
  private readonly teachers = signal<Teacher[]>([]);
  protected readonly problem = signal('');

  /** Somebody of the school life can already be the one who watches */
  protected readonly watchers = computed(() => {
    const known = this.measure()?.supervisor;
    const teachers = this.teachers();
    return known && !teachers.some(({ id }) => id === known.id)
      ? [known, ...teachers]
      : teachers;
  });
  protected readonly taskLabel = computed(() => TASKS[this.type()]);
  protected readonly canSuspend = computed(
    () => isSuspendable(this.type()) && !this.measure()?.liftedOn,
  );
  private readonly isWaiting = computed(
    () => this.canSuspend() && this.isSuspended(),
  );
  protected readonly hasDays = computed(
    () =>
      (isTemporaryExclusion(this.type()) && !this.isWaiting()) ||
      this.type() === 'access_ban',
  );
  protected readonly canPublish = computed(
    () =>
      !this.measure() &&
      !this.isDecision() &&
      this.abilities.can('record.handle'),
  );
  protected readonly heading = computed(() => {
    if (this.measure()) return 'Corriger';
    return this.isDecision() ? 'Préparer une sanction' : 'Donner une punition';
  });
  protected readonly description = computed(() => {
    const measure = this.measure();
    if (measure)
      return measure.isShown
        ? 'La famille l’a déjà : elle sera prévenue du changement.'
        : `Pour ${nameOf(measure.pupil)}.`;
    return this.isDecision()
      ? 'La direction la décidera. D’ici là, la famille ne voit rien.'
      : 'La famille la lira dans Gadia.';
  });
  protected readonly verb = computed(() => {
    if (this.measure()) return 'Enregistrer';
    return this.isDecision() ? 'Préparer' : 'Donner cette punition';
  });

  /** Null while something is missing */
  protected readonly body = computed(() => {
    const [type, reason] = [this.type(), this.reason().trim()];
    if (!this.chosen() || !reason) return null;
    const isDetention = type === 'detention';
    const [startMinute, endMinute] = [
      readTime(this.start()),
      readTime(this.end()),
    ];
    const hours = Number(this.hours()) || null;
    const isWaiting = this.isWaiting();
    if (isDetention && (!this.from() || startMinute === null)) return null;
    if (isDetention && (endMinute === null || endMinute <= startMinute!))
      return null;
    if (
      this.hasDays() &&
      (!this.from() || !this.to() || this.to() < this.from())
    )
      return null;
    if (type === 'community_service' && !hours) return null;
    if (type === 'work' && !this.task().trim()) return null;
    if (isWaiting && !this.suspendedUntil()) return null;
    const heardOn = type === 'access_ban' ? '' : this.heardOn();
    if (
      this.isDecision() &&
      this.isGiven() &&
      !heardOn &&
      type !== 'access_ban'
    )
      return null;
    return {
      type,
      reason,
      task: (this.taskLabel() && this.task().trim()) || null,
      startsOn: isDetention || this.hasDays() ? this.from() : null,
      endsOn: this.hasDays() ? this.to() : null,
      startMinute: isDetention ? startMinute : null,
      endMinute: isDetention ? endMinute : null,
      roomId: (isDetention && this.roomId()) || null,
      supervisorId: (isDetention && this.supervisorId()) || null,
      hours: type === 'community_service' ? hours : null,
      heardOn: heardOn || null,
      suspendedUntil: isWaiting
        ? this.suspendedUntil()
        : this.measure()?.liftedOn
          ? this.measure()!.suspendedUntil
          : null,
      decidedBy: this.measure()?.decidedBy ?? null,
    };
  });

  constructor() {
    effect(() => {
      if (this.type() === 'detention') untracked(() => this.loadPlaces());
    });
  }

  private loadPlaces() {
    if (this.rooms().length) return;
    forkJoin({
      rooms: this.api.call('rooms.index'),
      choices: this.api.call('schedules.choices'),
    }).subscribe({
      next: ({ rooms, choices }) => {
        this.rooms.set(rooms.filter(({ isActive }) => isActive));
        this.teachers.set(choices.teachers);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected choose(type: string) {
    this.type.set(type as MeasureType);
  }

  protected save() {
    const [body, pupil, measure] = [this.body(), this.chosen(), this.measure()];
    if (!body || !pupil) return;
    if (measure) {
      const sent = {
        params: { id: measure.id },
        body: { ...body, version: measure.version },
      };
      this.change.send(this.api.call('measures.update', sent), () =>
        this.done.emit('Changement enregistré.'),
      );
      return;
    }
    const from = {
      pupilId: pupil.id,
      incidentId: this.incidentId() ?? null,
      occurrenceId: this.lessonId() ?? null,
    };
    const text = `${MEASURE_NAMES[body.type]} pour ${nameOf(pupil)}`;
    if (this.isDecision())
      this.change.send(
        this.api.call('measures.prepare', {
          body: { ...from, ...body } as Prepared,
        }),
        () => this.done.emit(`Sanction ${ofName(nameOf(pupil))} préparée.`),
      );
    else
      this.change.send(
        this.api.call('measures.punish', {
          body: {
            ...from,
            ...body,
            publication: this.canPublish() ? this.publication()! : 'usual',
          } as Punished,
        }),
        () => this.done.emit(`${text} : c’est noté.`),
      );
  }
}

const writeHour = (minute: number | null | undefined) =>
  minute === null || minute === undefined ? '' : writeTime(minute);
