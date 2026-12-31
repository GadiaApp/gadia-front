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
  AeBadge,
  AeBanner,
  AeButton,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
} from '@gadia/aether-ui';
import { AeNotifyBlock, AePickMany } from '@gadia/aether-ui/timetable';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { listedName } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import { fullDay, writeMinute } from '../timetable/schedule';
import { groupsOf, roomsOf, spanOf, tooLate, writeField } from './day-texts';

type Lesson = Response<'absences.preview_group'>['lessons'][number];
type Group = Response<'schedules.choices'>['groups'][number];

const DAY = { from: 8 * 60, to: 18 * 60 };

/** Named one by one, below this number */
const FEW = 6;

/**
 * Notes that a class is out. The API says which lessons are cancelled, and which ones go on for
 * the pupils of the other classes.
 */
@Component({
  selector: 'gadia-outing-drawer',
  imports: [
    AeBadge,
    AeBanner,
    AeButton,
    AeField,
    AeFooter,
    AeInput,
    AeModal,
    AeNotifyBlock,
    AePickMany,
  ],
  template: `
    <ae-modal
      width="520px"
      placement="side"
      heading="Une classe en sortie"
      description="Ses cours sont annulés, le reste ne change pas."
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="outing"
        class="flex flex-col gap-4"
        (submit)="$event.preventDefault(); save()"
      >
        @if (problem() || change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <ae-field label="Classe ou groupe">
          <select #which aeInput required (change)="groupId.set(which.value)">
            <option value="">Choisissez une classe</option>
            @for (part of choices(); track part.label) {
              <optgroup [label]="part.label">
                @for (group of part.groups; track group.id) {
                  <option
                    [value]="group.id"
                    [selected]="group.id === groupId()"
                  >
                    {{ group.name }}
                  </option>
                }
              </optgroup>
            }
          </select>
        </ae-field>
        <div class="grid gap-3 sm:grid-cols-2">
          <ae-field label="Départ">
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
            label="Retour"
            [error]="
              start() && end() && !span()
                ? 'Le retour doit être après le départ.'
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
        <div class="flex flex-col gap-2">
          <p class="ae-label" aria-hidden="true">Accompagnateurs, facultatif</p>
          <p class="ae-small ae-muted">
            Ils sont notés « Demandé ailleurs » pendant la sortie.
          </p>
          <ae-pick-many
            label="Accompagnateurs, facultatif"
            searchLabel="Chercher un professeur"
            [items]="teachers()"
            [(chosen)]="escortIds"
          />
        </div>
        @if (busy()) {
          <ae-banner tone="warning">
            Déjà absent ou demandé ailleurs à ces heures : {{ busy() }}. Rien ne
            change pour ces personnes.
          </ae-banner>
        }
        @if (lessons()) {
          @if (toSettle(); as list) {
            <div role="status" class="ae-notify">
              <strong class="ae-ui">{{ list.title }}</strong>
              <span class="ae-small ae-muted">{{ list.detail }}</span>
            </div>
          }
          @for (day of days(); track day.date) {
            <section class="flex flex-col">
              <h3 class="ae-ui ae-strong">{{ fullDay(day.date) }}</h3>
              <ul>
                @for (lesson of day.lessons; track lesson.id) {
                  <li
                    class="flex items-center gap-3 border-t border-border py-2.5"
                  >
                    <strong class="ae-ui ae-num w-16 flex-none">{{
                      writeMinute(lesson.startMinute)
                    }}</strong>
                    <span class="flex min-w-0 flex-1 flex-col">
                      <span class="ae-ui"
                        >{{ lesson.subject.name }}, {{ roomsOf(lesson) }}</span
                      >
                      <span class="ae-small ae-muted">{{
                        lesson.isCancelled
                          ? groupsOf(lesson)
                          : 'Les élèves des autres classes gardent leur cours'
                      }}</span>
                    </span>
                    @if (lesson.isCancelled) {
                      <ae-badge icon="prohibit">Annulé</ae-badge>
                    } @else {
                      <ae-badge tone="success" icon="check-circle"
                        >Maintenu</ae-badge
                      >
                    }
                  </li>
                }
              </ul>
            </section>
          } @empty {
            <p class="ae-ui">Aucun cours pendant cette sortie.</p>
          }
          @if (days().length) {
            <ae-notify-block
              people="les élèves de la classe, leurs responsables et leurs professeurs"
              [seenAt]="seenAt()"
              [(urgent)]="isUrgent"
            />
          }
          @if (isLate()) {
            <ae-banner tone="warning">
              Les familles verront un de ces changements après le début du
              cours.
            </ae-banner>
          }
        }
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          type="submit"
          form="outing"
          variant="primary"
          [disabled]="!lessons()"
          [loading]="change.sending()"
        >
          Noter la sortie
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OutingDrawer implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown =
    takeUntilDestroyed<Response<'schedules.choices'>>();
  protected readonly change = injectChange();
  protected readonly fullDay = fullDay;
  protected readonly writeMinute = writeMinute;
  protected readonly groupsOf = groupsOf;
  protected readonly roomsOf = roomsOf;

  readonly day = input.required<string>();
  readonly shownAt = input<string | null>(null);
  readonly seenAt = input<string>();
  readonly done = output<string>();
  readonly closed = output<void>();

  private readonly groups = signal<Group[]>([]);
  protected readonly choices = computed(() =>
    [
      { label: 'Classes', kind: 'class' },
      { label: 'Groupes', kind: 'group' },
    ]
      .map(({ label, kind }) => ({
        label,
        groups: this.groups().filter((group) => group.kind === kind),
      }))
      .filter(({ groups }) => groups.length),
  );
  protected readonly groupId = signal('');
  protected readonly start = linkedSignal(() =>
    writeField(this.day(), DAY.from),
  );
  protected readonly end = linkedSignal(() => writeField(this.day(), DAY.to));
  protected readonly span = computed(() => spanOf(this.start(), this.end()));
  protected readonly problem = signal('');
  protected readonly isUrgent = signal(false);

  protected readonly teachers = signal<{ id: string; name: string }[]>([]);
  protected readonly escortIds = signal<string[]>([]);

  /** Those who are already away keep what they have */
  private readonly busyIds = signal<string[]>([]);
  protected readonly busy = computed(() => this.nameAll(this.busyIds()));

  /** The lessons that the escorts would give to other pupils */
  private readonly left = signal<Lesson[]>([]);
  protected readonly toSettle = computed(() => {
    const left = this.left();
    if (!left.length) return null;
    const names = left.map(
      (one) => `${groupsOf(one)} à ${writeMinute(one.startMinute)}`,
    );
    return {
      title: `${counted(left.length, 'cours', 'cours')} des accompagnateurs ${left.length > 1 ? 'seront' : 'sera'} à régler`,
      detail: left.length <= FEW ? listed(names) : '',
    };
  });

  /** Null until the API has said what would change */
  protected readonly lessons = signal<Lesson[] | null>(null);
  protected readonly days = computed(() => {
    const days = new Map<string, Lesson[]>();
    for (const lesson of this.lessons() ?? [])
      days.set(lesson.date, [...(days.get(lesson.date) ?? []), lesson]);
    return [...days].map(([date, lessons]) => ({ date, lessons }));
  });
  protected readonly isLate = computed(
    () =>
      !this.isUrgent() &&
      (this.lessons() ?? []).some((one) => tooLate(one, this.shownAt())),
  );

  constructor() {
    effect((onCleanup) => {
      const [groupId, span] = [this.groupId(), this.span()];
      const escortIds = this.escortIds();
      this.lessons.set(null);
      this.left.set([]);
      this.busyIds.set([]);
      if (!groupId || !span) return;
      this.problem.set('');
      const asked = this.api
        .call('absences.preview_group', {
          body: { ...span, groupId, escortIds },
        })
        .subscribe({
          next: ({ lessons, left, alreadyAway }) => {
            this.lessons.set(lessons);
            this.left.set(left);
            this.busyIds.set(alreadyAway);
          },
          error: (failure: ApiFailure) =>
            this.problem.set(describeFailure(failure)),
        });
      onCleanup(() => asked.unsubscribe());
    });
  }

  ngOnInit() {
    this.api
      .call('schedules.choices', { query: { day: this.day() } })
      .pipe(this.whileShown)
      .subscribe({
        next: ({ groups, teachers }) => {
          this.groups.set(groups);
          this.teachers.set(
            teachers
              .map((one) => ({ id: one.id, name: listedName(one) }))
              .sort((one, other) => one.name.localeCompare(other.name, 'fr')),
          );
        },
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  private nameAll(ids: string[]) {
    const known = this.teachers().filter(({ id }) => ids.includes(id));
    return listed(known.map(({ name }) => name));
  }

  protected save() {
    const [groupId, span] = [this.groupId(), this.span()];
    if (!span || !this.lessons()) return;
    const name = this.groups().find(({ id }) => id === groupId)?.name;
    const body = {
      ...span,
      groupId,
      escortIds: this.escortIds(),
      isUrgent: this.isUrgent(),
    };
    this.change.send(this.api.call('absences.declare_group', { body }), () =>
      this.done.emit(`Sortie notée : ${name}.`),
    );
  }
}
