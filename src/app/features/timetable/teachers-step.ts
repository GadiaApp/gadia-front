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
  AeCheckbox,
  AeSkeletonRows,
} from '@gadia/aether-ui';
import { AeNotifyBlock, AePickMany } from '@gadia/aether-ui/timetable';
import { Subscription } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { listedName, nameOf } from '@shared/person-name';
import { listed } from '@shared/texts';

import { peopleOf } from '../today/day-texts';
import { describeSkipped, OpenLesson, StepResult } from './lesson-texts';
import { UntilField } from './until-field';

type Teacher = Response<'days.substitutes'>['teachers'][number];

/**
 * Chooses everybody who gives one lesson: somebody can join the usual teacher, or take their place.
 */
@Component({
  selector: 'gadia-teachers-step',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeCheckbox,
    AeNotifyBlock,
    AePickMany,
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
    @if (lesson().teachers.length) {
      <fieldset class="flex flex-col gap-1.5">
        <legend class="ae-ui ae-strong">Dans ce cours</legend>
        @for (one of lesson().teachers; track one.id) {
          <ae-checkbox
            [label]="nameOf(one)"
            [value]="!leftIds().includes(one.id)"
            (valueChange)="keep(one.id, $event)"
          />
        }
      </fieldset>
    }
    @if (free(); as known) {
      <section class="flex flex-col gap-2">
        <h4 class="ae-ui ae-strong">Libres à cette heure</h4>
        <ae-pick-many
          [label]="
            lesson().subject.isGeneric
              ? 'Personnes libres'
              : 'Professeurs libres'
          "
          [searchLabel]="
            lesson().subject.isGeneric
              ? 'Chercher une personne libre'
              : 'Chercher un professeur libre'
          "
          [items]="known"
          [(chosen)]="addedIds"
        />
      </section>
    } @else if (!problem()) {
      <ae-skeleton-rows />
    }
    @if (!lesson().isExtra) {
      <gadia-until-field [from]="lesson().date" [(until)]="until" />
    }
    <ae-notify-block
      [people]="people()"
      [seenAt]="seenAt()"
      [(urgent)]="isUrgent"
    />
    <button
      aeButton
      variant="primary"
      class="self-start"
      [disabled]="!isReady()"
      [loading]="change.sending()"
      (click)="save()"
    >
      Enregistrer
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
})
export class TeachersStep {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();
  protected readonly nameOf = nameOf;

  readonly lesson = input.required<OpenLesson['lesson']>();
  readonly seenAt = input<string>();
  readonly done = output<StepResult>();

  protected readonly problem = signal('');
  protected readonly leftIds = signal<string[]>([]);
  protected readonly addedIds = signal<string[]>([]);
  protected readonly isUrgent = signal(false);
  protected readonly until = signal<string | undefined>(undefined);

  /** Null until the first answer */
  private readonly teachers = signal<Teacher[] | null>(null);
  private pending = Subscription.EMPTY;

  protected readonly free = computed(
    () =>
      this.teachers()?.map((one) => ({
        id: one.id,
        name: listedName(one),
        hint: listed(one.subjectsWithPupils),
      })) ?? null,
  );
  private readonly next = computed(() => [
    ...this.lesson()
      .teachers.map(({ id }) => id)
      .filter((id) => !this.leftIds().includes(id)),
    ...this.addedIds(),
  ]);
  protected readonly isReady = computed(() => {
    const until = this.until();
    const isDated = until === undefined || until >= this.lesson().date;
    const isChanged = this.leftIds().length + this.addedIds().length > 0;
    return isDated && isChanged && this.next().length > 0;
  });
  protected readonly people = computed(() => {
    const added = (this.teachers() ?? []).filter(({ id }) =>
      this.addedIds().includes(id),
    );
    const pupils = peopleOf([this.lesson()]);
    return added.length ? `${pupils}, et ${listed(added.map(nameOf))}` : pupils;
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
      .call('days.substitutes', { params: { id } })
      .subscribe({
        next: ({ teachers }) => this.teachers.set(teachers),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected keep(id: string, isKept: boolean) {
    this.leftIds.update((ids) => [
      ...ids.filter((one) => one !== id),
      ...(isKept ? [] : [id]),
    ]);
  }

  protected save() {
    const { id, version } = this.lesson();
    const body = {
      version,
      isUrgent: this.isUrgent(),
      teacherIds: this.next(),
      until: this.until(),
    };
    this.change.send(
      this.api.call('day_changes.change_teachers', { params: { id }, body }),
      ({ skipped }) =>
        this.done.emit({
          text: this.lesson().subject.isGeneric
            ? 'Les intervenants ont changé.'
            : 'Les professeurs de ce cours ont changé.',
          left: describeSkipped(skipped, 'son professeur'),
        }),
    );
  }
}
