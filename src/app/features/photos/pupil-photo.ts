import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  AeBanner,
  AeSettingRow,
  AeSkeletonRows,
  AeSwitch,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';

import { PhotoChanger } from './photo-changer';

/**
 * The photo of a pupil, and whether the family lets the school use it.
 */
@Component({
  selector: 'gadia-pupil-photo',
  imports: [AeBanner, AeSettingRow, AeSkeletonRows, AeSwitch, PhotoChanger],
  template: `
    @if (problem() || change.problem(); as text) {
      <ae-banner class="mb-4" tone="danger">{{ text }}</ae-banner>
    }
    @if (data(); as shown) {
      <gadia-photo-changer
        [personId]="pupilId()"
        [photo]="shown.photo"
        [canChange]="shown.canChange && shown.isAllowed === true"
        (changed)="refresh()"
      >
        @if (shown.canChange) {
          <ae-setting-row
            label="Diffusion autorisée"
            description="Si la famille refuse, la photo est effacée et Gadia n’en accepte plus."
          >
            <ae-switch
              aria-label="Diffusion autorisée"
              [value]="shown.isAllowed === true"
              [disabled]="change.sending()"
              (valueChange)="allow($event)"
            />
          </ae-setting-row>
        }
      </gadia-photo-changer>
    } @else if (!problem()) {
      <ae-skeleton-rows [rows]="2" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PupilPhoto {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();

  readonly pupilId = input.required<string>();
  readonly changed = output();

  protected readonly data = signal<Response<'photos.pupil'> | null>(null);
  protected readonly problem = signal('');

  constructor() {
    effect((onCleanup) => {
      const id = this.pupilId();
      untracked(() => this.data.set(null));
      const answer = this.read(id);
      onCleanup(() => answer.unsubscribe());
    });
  }

  protected allow(isAllowed: boolean) {
    const body = { pupilIds: [this.pupilId()], isAllowed };
    this.change.send(this.api.call('photos.allow', { body }), () =>
      this.refresh(),
    );
  }

  protected refresh() {
    this.read(this.pupilId());
    this.changed.emit();
  }

  private read(id: string) {
    return this.api.call('photos.pupil', { params: { id } }).subscribe({
      next: (data) => {
        this.problem.set('');
        this.data.set(data);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }
}
