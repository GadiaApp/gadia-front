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
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AeBanner,
  AeButton,
  AeCheckbox,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
} from '@gadia/aether-ui';
import { AeNotifyBlock, AePickMany } from '@gadia/aether-ui/timetable';
import { forkJoin, map } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { listedName } from '@shared/person-name';
import { ROLE_NAMES } from '@shared/roles';
import { counted, listed } from '@shared/texts';

import { readTime } from '../hours/week-plan';
import { writeMinute } from '../timetable/schedule';
import { describeClashes, titleOf } from './day-texts';

interface Known {
  choices: Response<'schedules.choices'>;
  subjects: Response<'subjects.index'>;
  staff: Response<'days.staff'>['people'];
}
type Check = Response<'days.check_extra'>;

const STEP = 5;

/**
 * Adds a lesson that no timetable has: a test for several classes, a conference. The lessons of the
 * same pupils at the same time are listed before anything is written.
 */
@Component({
  selector: 'gadia-extra-drawer',
  imports: [
    AeBanner,
    AeButton,
    AeCheckbox,
    AeField,
    AeFooter,
    AeInput,
    AeModal,
    AeNotifyBlock,
    AePickMany,
  ],
  template: `
    <ae-modal
      width="560px"
      placement="side"
      heading="Ajouter un cours"
      description="Un seul jour, sans toucher à l’emploi du temps de l’année."
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <div class="flex flex-col gap-4">
        @if (problem() || change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <ae-field
          label="Matière ou activité"
          help="C’est le nom que tout le monde lit. La direction peut en créer d’autres dans « Matières »."
        >
          <select #what aeInput required (change)="subjectId.set(what.value)">
            <option value="">Choisissez une matière ou une activité</option>
            @for (group of subjectGroups(); track group.label) {
              <optgroup [label]="group.label">
                @for (one of group.subjects; track one.id) {
                  <option [value]="one.id" [selected]="one.id === subjectId()">
                    {{ one.name }}
                  </option>
                }
              </optgroup>
            }
          </select>
        </ae-field>
        <div class="grid gap-3 sm:grid-cols-3">
          <ae-field label="Jour">
            <input
              #date
              aeInput
              required
              type="date"
              [value]="heldOn()"
              (change)="heldOn.set(date.value)"
            />
          </ae-field>
          <ae-field label="Début">
            <input
              #first
              aeInput
              required
              type="time"
              step="300"
              [value]="from()"
              (change)="from.set(first.value)"
            />
          </ae-field>
          <ae-field label="Fin" [error]="hoursError()">
            <input
              #last
              aeInput
              required
              type="time"
              step="300"
              [value]="to()"
              (change)="to.set(last.value)"
            />
          </ae-field>
        </div>
        <section class="flex flex-col gap-2">
          <h3 class="ae-ui ae-strong">Classes et groupes</h3>
          <ae-pick-many
            label="Classes et groupes"
            searchLabel="Chercher une classe ou un groupe"
            [items]="groups()"
            [(chosen)]="groupIds"
          />
        </section>
        <section class="flex flex-col gap-2">
          <h3 class="ae-ui ae-strong">{{ peopleLabel() }}</h3>
          <ae-pick-many
            [label]="peopleLabel()"
            [searchLabel]="
              isGeneric()
                ? 'Chercher un professeur ou un autre personnel'
                : 'Chercher un professeur'
            "
            [items]="teachers()"
            [(chosen)]="teacherIds"
          />
        </section>
        @if (check(); as found) {
          @if (obstacle()) {
            <ae-banner tone="warning" heading="Ce n’est pas possible ainsi">
              {{ obstacle() }}
            </ae-banner>
          } @else if (found.lessons.length) {
            <ae-banner
              tone="warning"
              [heading]="
                counted(
                  found.lessons.length,
                  'cours sera annulé',
                  'cours seront annulés'
                )
              "
            >
              Les mêmes élèves y sont attendus. Ils reviennent si vous annulez
              le cours ajouté.
              <ul class="list-disc pl-5">
                @for (one of found.lessons; track one.id) {
                  <li>
                    {{ titleOf(one) }}, {{ writeMinute(one.startMinute) }}
                  </li>
                }
              </ul>
            </ae-banner>
            <ae-checkbox
              label="Remplacer ces cours"
              [value]="replaces()"
              (valueChange)="replaces.set($event)"
            />
          }
          <ae-field
            label="Salle, facultative"
            help="Salles libres à cette heure."
          >
            <select #where aeInput (change)="roomId.set(where.value)">
              <option value="">Sans salle</option>
              <option [value]="later" [selected]="roomId() === later">
                Salle à confirmer
              </option>
              @for (room of found.rooms; track room.id) {
                <option [value]="room.id" [selected]="room.id === roomId()">
                  {{ room.name
                  }}{{
                    room.capacity ? ', ' + counted(room.capacity, 'place') : ''
                  }}
                </option>
              }
            </select>
          </ae-field>
          <ae-notify-block
            people="les élèves et leurs responsables"
            [seenAt]="seenAt()"
            [(urgent)]="isUrgent"
          />
        }
      </div>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Annuler</button>
        <button
          aeButton
          variant="primary"
          [disabled]="!canSave()"
          [loading]="change.sending()"
          (click)="save()"
        >
          Ajouter ce cours
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExtraDrawer implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown = takeUntilDestroyed<Known>();
  protected readonly change = injectChange();
  protected readonly counted = counted;
  protected readonly titleOf = titleOf;
  protected readonly writeMinute = writeMinute;

  /** What the list of the rooms gives while nobody knows which one */
  protected readonly later = 'later';

  /** The day that the page shows */
  readonly day = input.required<string>();
  readonly seenAt = input<string>();
  readonly done = output<string>();
  readonly closed = output<void>();

  private readonly known = signal<Known | null>(null);
  protected readonly problem = signal('');
  protected readonly subjects = computed(() =>
    (this.known()?.subjects ?? []).filter(({ isActive }) => isActive),
  );
  protected readonly subjectGroups = computed(() =>
    [
      {
        label: 'Activités',
        subjects: this.subjects().filter(({ isGeneric }) => isGeneric),
      },
      {
        label: 'Matières',
        subjects: this.subjects().filter(({ isGeneric }) => !isGeneric),
      },
    ].filter(({ subjects }) => subjects.length),
  );
  protected readonly groups = computed(
    () =>
      this.known()?.choices.groups.map(({ id, name }) => ({ id, name })) ?? [],
  );

  /** What is not taught can also be given by the rest of the staff */
  protected readonly isGeneric = computed(
    () =>
      this.subjects().find(({ id }) => id === this.subjectId())?.isGeneric ??
      false,
  );
  protected readonly peopleLabel = computed(() =>
    this.isGeneric() ? 'Intervenants' : 'Professeurs',
  );
  protected readonly teachers = computed(() => {
    const { choices, staff = [] } = this.known() ?? {};
    const teachers = choices?.teachers ?? [];
    const known = new Set(teachers.map(({ id }) => id));
    const others = this.isGeneric()
      ? staff.filter(({ id }) => !known.has(id))
      : [];
    return [
      ...teachers.map((one) => ({ id: one.id, name: listedName(one) })),
      ...others.map((one) => ({
        id: one.id,
        name: listedName(one),
        hint: listed(one.roles.map((role) => ROLE_NAMES[role])),
      })),
    ].sort((one, other) => one.name.localeCompare(other.name, 'fr'));
  });

  protected readonly subjectId = signal('');
  protected readonly heldOn = linkedSignal(() => this.day());
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly groupIds = signal<string[]>([]);

  /** Who cannot give the new subject is no longer chosen */
  protected readonly teacherIds = linkedSignal<{ id: string }[], string[]>({
    source: this.teachers,
    computation: (people, former) =>
      (former?.value ?? []).filter((id) => people.some((one) => one.id === id)),
  });
  protected readonly roomId = signal('');
  protected readonly isUrgent = signal(false);
  protected readonly replaces = signal(false);

  private readonly hours = computed(() => {
    const [startMinute, endMinute] = [
      readTime(this.from()),
      readTime(this.to()),
    ];
    return startMinute === null || endMinute === null
      ? null
      : { startMinute, endMinute };
  });
  protected readonly hoursError = computed(() => {
    const hours = this.hours();
    if (!hours) return undefined;
    if (hours.endMinute <= hours.startMinute)
      return 'La fin doit être après le début.';
    return hours.startMinute % STEP || hours.endMinute % STEP
      ? 'De 5 en 5 minutes.'
      : undefined;
  });

  /** Null until there is enough to ask the API */
  private readonly moment = computed(() => {
    const [day, hours, groupIds] = [
      this.heldOn(),
      this.hours(),
      this.groupIds(),
    ];
    if (!day || !hours || this.hoursError() || !groupIds.length) return null;
    return { day, ...hours, groupIds, teacherIds: this.teacherIds() };
  });
  protected readonly check = signal<Check | null>(null);
  protected readonly obstacle = computed(() => {
    const check = this.check();
    if (!check) return '';
    if (!check.isOpen) return 'L’établissement est fermé ce jour-là.';
    if (!check.canReplace)
      return 'Un cours des mêmes élèves ne peut pas être annulé : son appel est fait, ou il concerne une classe que vous ne suivez pas.';
    return describeClashes(check.clashes);
  });
  protected readonly canSave = computed(() => {
    const check = this.check();
    const isAgreed = this.replaces() || !check?.lessons.length;
    return !!check && !this.obstacle() && isAgreed && !!this.subjectId();
  });

  constructor() {
    effect((onCleanup) => {
      const body = this.moment();
      untracked(() => {
        this.check.set(null);
        this.replaces.set(false);
        this.problem.set('');
      });
      if (!body) return;
      const asked = this.api.call('days.check_extra', { body }).subscribe({
        next: (check) => {
          this.check.set(check);
          if (check.rooms.every(({ id }) => id !== this.roomId()))
            this.roomId.update((id) => (id === this.later ? id : ''));
        },
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
      onCleanup(() => asked.unsubscribe());
    });
  }

  ngOnInit() {
    forkJoin({
      choices: this.api.call('schedules.choices', {
        query: { day: this.day() },
      }),
      subjects: this.api.call('subjects.index'),
      staff: this.api
        .call('days.staff', { params: { day: this.day() } })
        .pipe(map(({ people }) => people)),
    })
      .pipe(this.whileShown)
      .subscribe({
        next: (known) => this.known.set(known),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected save() {
    const [moment, check] = [this.moment(), this.check()];
    if (!moment || !check) return;
    const isRoomPending = this.roomId() === this.later;
    const body = {
      ...moment,
      subjectId: this.subjectId(),
      roomIds: this.roomId() && !isRoomPending ? [this.roomId()] : [],
      isRoomPending,
      isUrgent: this.isUrgent(),
      replaced: check.lessons.map(({ id, version }) => ({ id, version })),
    };
    const subject = this.subjects().find(({ id }) => id === this.subjectId())!;
    this.change.send(this.api.call('day_changes.add', { body }), () =>
      this.done.emit(`Cours ajouté : ${subject.name}.`),
    );
  }
}
