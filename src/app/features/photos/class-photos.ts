import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import {
  AeBanner,
  AeEmptyState,
  AeModal,
  AeSegmentedControl,
  AeSkeletonRows,
} from '@gadia/aether-ui';
import { map, Observable } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { nameOf } from '@shared/person-name';

import { PhotoGrid, Photographed } from './photo-grid';
import { PupilPhoto } from './pupil-photo';

type Shown = 'pupils' | 'team';

const SHOWN: { value: Shown; label: string }[] = [
  { value: 'pupils', label: 'Élèves' },
  { value: 'team', label: 'Équipe pédagogique' },
];

/**
 * The photos of the pupils of a class or group, or of its teachers.
 */
@Component({
  selector: 'gadia-class-photos',
  imports: [
    AeBanner,
    AeEmptyState,
    AeModal,
    AeSegmentedControl,
    AeSkeletonRows,
    PhotoGrid,
    PupilPhoto,
  ],
  template: `
    <div class="flex flex-col gap-5">
      <ae-segmented-control
        class="self-start"
        label="Qui montrer"
        [options]="choices"
        [value]="shown()"
        (valueChange)="shown.set($event ?? 'pupils')"
      />
      @if (problem(); as text) {
        <ae-banner tone="danger">{{ text }}</ae-banner>
      } @else if (people(); as all) {
        @if (all.length) {
          <gadia-photo-grid
            [people]="all"
            [heading]="title()"
            [canChange]="canChange && shown() === 'pupils'"
            (opened)="openId.set($event)"
          />
        } @else {
          <ae-empty-state
            icon="student"
            [heading]="shown() === 'team' ? 'Aucun professeur' : 'Aucun élève'"
          >
            Les photos s’afficheront ici.
          </ae-empty-state>
        }
      } @else {
        <ae-skeleton-rows [rows]="6" />
      }
    </div>
    <ae-modal
      [heading]="openName()"
      [open]="openId() !== null"
      (openChange)="$event || openId.set(null)"
    >
      @if (openId(); as id) {
        <gadia-pupil-photo [pupilId]="id" (changed)="load()" />
      }
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClassPhotos {
  private readonly api = inject(ApiClient);
  protected readonly canChange = inject(Abilities).can('photo.change');
  protected readonly choices = SHOWN;

  readonly groupId = input.required<string>();

  /** Name of the class, and its year */
  readonly heading = input.required<string>();

  protected readonly shown = signal<Shown>('pupils');
  protected readonly title = computed(() =>
    this.shown() === 'team'
      ? `Équipe pédagogique, ${this.heading()}`
      : this.heading(),
  );
  protected readonly people = signal<Photographed[] | null>(null);
  protected readonly problem = signal('');
  protected readonly openId = signal<string | null>(null);
  protected readonly openName = computed(() => {
    const person = this.people()?.find(({ id }) => id === this.openId());
    return person ? nameOf(person) : '';
  });

  constructor() {
    effect((onCleanup) => {
      this.groupId();
      this.shown();
      const answer = untracked(() => {
        this.people.set(null);
        return this.load();
      });
      onCleanup(() => answer.unsubscribe());
    });
  }

  protected load() {
    return this.read().subscribe({
      next: (people) => {
        this.problem.set('');
        this.people.set(people);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  private read(): Observable<Photographed[]> {
    const params = { id: this.groupId() };
    return this.shown() === 'team'
      ? this.api
          .call('photos.team', { params })
          .pipe(map(({ people }) => people))
      : this.api
          .call('photos.group', { params })
          .pipe(map(({ pupils }) => pupils));
  }
}
