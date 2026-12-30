import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AeBanner,
  AeButton,
  AeField,
  AeFooter,
  AeIcon,
  AeInput,
  AeModal,
  AeSegmentedControl,
} from '@gadia/aether-ui';
import { AePickMany } from '@gadia/aether-ui/timetable';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { listedName, nameOf } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import { addDays, writeMinute } from '../timetable/schedule';
import {
  groupsOf,
  isDuring,
  spanOf,
  TeacherAbsence,
  writeField,
} from './day-texts';

type Lesson = Response<'schedules.teacher'>['lessons'][number];
type Choices = Response<'schedules.choices'>;

const DAY = { from: 8 * 60, to: 18 * 60 };
const LONGEST_REASON = 300;

/** The API gives six weeks of lessons at most */
const PREVIEW = 41;

/** Named one by one, below this number */
const FEW = 6;

/**
 * Notes the absence of a teacher, or corrects its dates. Its reason is only for the management:
 * it never comes back here unless somebody asks for it, and the log keeps this reading.
 */
@Component({
  selector: 'gadia-absence-drawer',
  imports: [
    AeBanner,
    AeButton,
    AeField,
    AeFooter,
    AeIcon,
    AeInput,
    AeModal,
    AePickMany,
    AeSegmentedControl,
  ],
  template: `
    <ae-modal
      width="500px"
      placement="side"
      [heading]="
        absence()
          ? isDuty()
            ? 'Modifier une demande'
            : 'Modifier une absence'
          : 'Un professeur n’est pas là'
      "
      [description]="absence() ? nameOf(absence()!.teacher) : undefined"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="absence"
        class="flex flex-col gap-4"
        (submit)="$event.preventDefault(); save()"
      >
        @if (problem() || change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        @if (!absence()) {
          <ae-segmented-control
            label="Pourquoi"
            [options]="kinds"
            [value]="isDuty()"
            (valueChange)="isDuty.set(!!$event)"
          />
          @if (isMany()) {
            <ae-pick-many
              label="Professeurs"
              searchLabel="Chercher un professeur"
              [items]="items()"
              [(chosen)]="teacherIds"
            />
          } @else {
            <ae-field label="Professeur">
              <select #who aeInput required (change)="teacherId.set(who.value)">
                <option value="">Choisissez un professeur</option>
                @for (one of teachers(); track one.id) {
                  <option [value]="one.id" [selected]="one.id === teacherId()">
                    {{ listedName(one) }}
                  </option>
                }
              </select>
            </ae-field>
            <button
              aeButton
              size="sm"
              variant="quiet"
              class="self-start"
              (click)="chooseMany()"
            >
              Plusieurs professeurs
            </button>
          }
        }
        <div class="grid gap-3 sm:grid-cols-2">
          <ae-field label="Début">
            <input
              #first
              aeInput
              required
              type="datetime-local"
              [value]="start()"
              (change)="start.set(first.value)"
            />
          </ae-field>
          <ae-field
            label="Fin"
            [error]="
              start() && end() && !span()
                ? 'La fin doit être après le début.'
                : undefined
            "
          >
            <input
              #last
              aeInput
              required
              type="datetime-local"
              [value]="end()"
              (change)="end.set(last.value)"
            />
          </ae-field>
        </div>
        @if (isDuty()) {
          <ae-field
            label="Objet"
            help="Le professeur le lit dans son emploi du temps, et tout le personnel aussi."
          >
            <input
              #what
              aeInput
              required
              autocomplete="off"
              maxlength="100"
              placeholder="Jury, réunion, conseil"
              [value]="duty()"
              (input)="duty.set(what.value)"
            />
          </ae-field>
        } @else if (!absence()) {
          <ae-field label="Motif, facultatif">
            <input
              #why
              aeInput
              autocomplete="off"
              [maxLength]="longest"
              (change)="typedReason.set(why.value)"
            />
          </ae-field>
          <p class="ae-ui flex gap-2">
            <ae-icon size="sm" weight="fill" name="lock-simple" />
            <span
              >Seule la direction pourra relire ce motif. Les élèves, les
              familles et les professeurs verront seulement les cours
              changés.</span
            >
          </p>
        } @else if (canReadReason) {
          @if (reason(); as known) {
            <p class="ae-ui"><strong>Motif :</strong> {{ known }}</p>
          } @else {
            <button
              aeButton
              size="sm"
              icon="lock-simple"
              class="self-start"
              (click)="readReason()"
            >
              Lire le motif
            </button>
          }
        }
        @if (toSettle(); as list) {
          <div role="status" class="ae-notify">
            <strong class="ae-ui">{{ list.title }}</strong>
            @if (list.detail) {
              <span class="ae-small ae-muted">{{ list.detail }}</span>
            }
          </div>
        }
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          type="submit"
          form="absence"
          variant="primary"
          [disabled]="!canSave()"
          [loading]="change.sending()"
        >
          {{
            absence()
              ? isDuty()
                ? 'Enregistrer'
                : 'Enregistrer les dates'
              : isDuty()
                ? 'Noter la demande'
                : 'Déclarer l’absence'
          }}
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AbsenceDrawer implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown = takeUntilDestroyed<Choices>();
  protected readonly change = injectChange();
  protected readonly nameOf = nameOf;
  protected readonly listedName = listedName;
  protected readonly longest = LONGEST_REASON;
  protected readonly canReadReason = inject(Abilities).can('absence.reason');

  /** The day that the page shows */
  readonly day = input.required<string>();

  /** The one to correct. Missing for a new one. */
  readonly absence = input<TeacherAbsence>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly teachers = signal<Choices['teachers']>([]);
  protected readonly teacherId = linkedSignal(
    () => this.absence()?.teacher.id ?? '',
  );
  protected readonly start = linkedSignal(() => {
    const { startsOn, startMinute } = this.absence() ?? {};
    return writeField(startsOn ?? this.day(), startMinute ?? DAY.from);
  });
  protected readonly end = linkedSignal(() => {
    const { endsOn, endMinute } = this.absence() ?? {};
    return writeField(endsOn ?? this.day(), endMinute ?? DAY.to);
  });
  protected readonly span = computed(() => spanOf(this.start(), this.end()));
  protected readonly kinds = [
    { value: false, label: 'Absent' },
    { value: true, label: 'Demandé ailleurs' },
  ];
  protected readonly isDuty = linkedSignal(
    () => this.absence()?.kind === 'duty',
  );
  protected readonly duty = linkedSignal(() => this.absence()?.title ?? '');

  /** Several people at once, as for a strike */
  protected readonly isMany = signal(false);
  protected readonly teacherIds = signal<string[]>([]);
  protected readonly items = computed(() =>
    this.teachers().map((one) => ({ id: one.id, name: listedName(one) })),
  );
  private readonly chosenIds = computed(() =>
    this.isMany()
      ? this.teacherIds()
      : [this.teacherId()].filter((id) => id !== ''),
  );
  protected readonly canSave = computed(
    () =>
      !!this.span() &&
      this.chosenIds().length > 0 &&
      (!this.isDuty() || !!this.duty().trim()),
  );
  protected readonly problem = signal('');
  protected readonly reason = signal('');
  protected readonly typedReason = signal('');

  /** Null until they are read */
  private readonly lessons = signal<Lesson[] | null>(null);

  protected readonly toSettle = computed(() => {
    const [span, lessons] = [this.span(), this.lessons()];
    if (!span || !lessons || !this.teacherId()) return null;
    const held = lessons.filter(
      (one) => !one.isCancelled && isDuring(span, one),
    );
    if (!held.length)
      return { title: 'Aucun cours pendant cette absence', detail: '' };
    const names = held.map(
      (one) => `${groupsOf(one)} à ${writeMinute(one.startMinute)}`,
    );
    return {
      title: `${counted(held.length, 'cours', 'cours')} ${held.length > 1 ? 'seront' : 'sera'} à régler`,
      detail: held.length <= FEW ? listed(names) : '',
    };
  });

  constructor() {
    effect((onCleanup) => {
      const id = this.isMany() ? '' : this.teacherId();
      const span = this.span();
      this.lessons.set(null);
      if (!id || !span) return;
      const { startsOn: from, endsOn } = span;
      const last = addDays(from, PREVIEW);
      const query = { from, to: endsOn < last ? endsOn : last };
      const asked = this.api
        .call('schedules.teacher', { params: { id }, query })
        .subscribe({
          next: ({ lessons }) => this.lessons.set(lessons),
          error: () => this.lessons.set(null),
        });
      onCleanup(() => asked.unsubscribe());
    });
  }

  ngOnInit() {
    if (this.absence()) return;
    this.api
      .call('schedules.choices', { query: { day: this.day() } })
      .pipe(this.whileShown)
      .subscribe({
        next: ({ teachers }) =>
          this.teachers.set(
            [...teachers].sort((one, other) =>
              listedName(one).localeCompare(listedName(other), 'fr'),
            ),
          ),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  /** Who was already chosen stays so */
  protected chooseMany() {
    this.teacherIds.set(this.chosenIds());
    this.isMany.set(true);
  }

  protected readReason() {
    const params = { id: this.absence()!.id };
    this.change.send(
      this.api.call('absences.reason', { params }),
      ({ reason }) => this.reason.set(reason ?? 'aucun motif n’a été noté.'),
    );
  }

  protected save() {
    const [span, absence] = [this.span(), this.absence()];
    if (!span) return;
    if (absence) {
      this.change.send(
        this.api.call('absences.change_teacher', {
          params: { id: absence.id },
          body: this.isDuty() ? { ...span, duty: this.duty().trim() } : span,
        }),
        () =>
          this.done.emit(
            this.isDuty()
              ? 'Demande enregistrée.'
              : 'Dates de l’absence enregistrées.',
          ),
      );
      return;
    }
    const teacherIds = this.chosenIds();
    const said = this.isDuty()
      ? { duty: this.duty().trim() }
      : { reason: this.typedReason().trim() || null };
    this.change.send(
      this.api.call('absences.declare_teacher', {
        body: { ...span, teacherIds, ...said },
      }),
      ({ ids, alreadyAway }) => this.done.emit(this.describe(ids, alreadyAway)),
    );
  }

  /** Those who were already away keep the absence that they had */
  private describe(ids: string[], alreadyAway: string[]) {
    const nameAll = (known: string[]) =>
      listed(
        this.teachers()
          .filter(({ id }) => known.includes(id))
          .map(nameOf),
      );
    if (!ids.length)
      return 'Ces professeurs étaient déjà notés à ces heures : rien n’a changé.';
    const what = this.isDuty() ? 'demandé ailleurs' : 'absent';
    const count = this.chosenIds().length - alreadyAway.length;
    const text =
      count === 1
        ? `${nameAll(this.chosenIds().filter((id) => !alreadyAway.includes(id)))} ${what} : c’est noté.`
        : `${count} professeurs sont notés ${what}s.`;
    return alreadyAway.length
      ? `${text} Déjà noté : ${nameAll(alreadyAway)}.`
      : text;
  }
}
