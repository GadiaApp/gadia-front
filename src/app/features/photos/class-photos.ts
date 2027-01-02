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
  AeSkeletonRows,
} from '@gadia/aether-ui';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { nameOf } from '@shared/person-name';

import { PhotoFrame } from './photo-frame';
import { PupilPhoto } from './pupil-photo';

/**
 * The photos of a class or group, eight on a line, as they are printed.
 */
@Component({
  selector: 'gadia-class-photos',
  imports: [
    AeBanner,
    AeEmptyState,
    AeModal,
    AeSkeletonRows,
    PhotoFrame,
    PupilPhoto,
  ],
  template: `
    @if (problem(); as text) {
      <ae-banner tone="danger">{{ text }}</ae-banner>
    } @else if (data(); as shown) {
      @if (shown.pupils.length) {
        <section data-print>
          <h2 class="ae-heading hidden print:mb-4 print:block">
            {{ heading() }}
          </h2>
          <ul
            class="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4 lg:grid-cols-8 print:grid-cols-8 print:gap-x-3 print:gap-y-5"
            aria-label="Trombinoscope"
          >
            @for (pupil of shown.pupils; track pupil.id) {
              <li class="ae-ui flex min-w-0 break-inside-avoid flex-col">
                @if (canChange) {
                  <button
                    type="button"
                    class="cursor-pointer"
                    [attr.aria-label]="'Photo de ' + nameOf(pupil)"
                    (click)="openId.set(pupil.id)"
                  >
                    <gadia-photo-frame [photo]="pupil.photo" />
                  </button>
                } @else {
                  <gadia-photo-frame [photo]="pupil.photo" />
                }
                <span class="mt-1.5 break-words uppercase">{{
                  pupil.lastName
                }}</span>
                <span class="break-words">{{ pupil.firstName }}</span>
              </li>
            }
          </ul>
        </section>
      } @else {
        <ae-empty-state icon="student" heading="Aucun élève">
          Les photos des élèves inscrits s’afficheront ici.
        </ae-empty-state>
      }
    } @else {
      <ae-skeleton-rows [rows]="6" />
    }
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
  protected readonly nameOf = nameOf;

  readonly groupId = input.required<string>();

  /** Title of the sheet of paper */
  readonly heading = input.required<string>();

  protected readonly data = signal<Response<'photos.group'> | null>(null);
  protected readonly problem = signal('');
  protected readonly openId = signal<string | null>(null);
  protected readonly openName = computed(() => {
    const pupil = this.data()?.pupils.find(({ id }) => id === this.openId());
    return pupil ? nameOf(pupil) : '';
  });

  constructor() {
    effect((onCleanup) => {
      this.groupId();
      untracked(() => this.data.set(null));
      const answer = untracked(() => this.load());
      onCleanup(() => answer.unsubscribe());
    });
  }

  protected load() {
    const params = { id: this.groupId() };
    return this.api.call('photos.group', { params }).subscribe({
      next: (data) => {
        this.problem.set('');
        this.data.set(data);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }
}
