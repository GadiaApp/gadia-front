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
  AeButton,
  AeSettingRow,
  AeSkeletonRows,
  AeSwitch,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { PHOTO_KINDS, photoBody, readImage } from '@shared/photo-file';

import { PhotoEditor } from './photo-editor';
import { PhotoFrame } from './photo-frame';
import { Webcam } from './webcam';

/**
 * The photo of a pupil: seen by those who follow them, and changed by those who have the right.
 */
@Component({
  selector: 'gadia-pupil-photo',
  imports: [
    AeBanner,
    AeButton,
    AeSettingRow,
    AeSkeletonRows,
    AeSwitch,
    PhotoEditor,
    PhotoFrame,
    Webcam,
  ],
  template: `
    @if (problem() || change.problem(); as text) {
      <ae-banner class="mb-4" tone="danger">{{ text }}</ae-banner>
    }
    @if (image(); as chosen) {
      <gadia-photo-editor
        [image]="chosen"
        [sending]="change.sending()"
        (finished)="save($event)"
        (cancelled)="forget()"
      />
    } @else if (isFilming()) {
      <gadia-webcam (taken)="edit($event)" (cancelled)="forget()" />
    } @else if (data(); as shown) {
      <div class="flex flex-wrap items-start gap-6">
        <gadia-photo-frame class="w-[120px]" [photo]="shown.photo" />
        <div class="flex min-w-0 flex-[1_1_260px] flex-col gap-4">
          @if (!shown.photo) {
            <p class="ae-ui ae-muted">Pas de photo.</p>
          }
          @if (shown.canChange) {
            @if (shown.isAllowed) {
              <div class="flex flex-wrap gap-2.5">
                <button aeButton type="button" (click)="file.click()">
                  Choisir un fichier
                </button>
                <button aeButton type="button" (click)="isFilming.set(true)">
                  Activer la webcam
                </button>
                @if (shown.photo) {
                  <button
                    aeButton
                    type="button"
                    icon="trash"
                    [loading]="change.sending()"
                    (click)="remove()"
                  >
                    Supprimer la photo
                  </button>
                }
              </div>
              <input
                #file
                hidden
                type="file"
                [accept]="kinds"
                (change)="open(file)"
              />
            }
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
        </div>
      </div>
    } @else if (!problem()) {
      <ae-skeleton-rows [rows]="2" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PupilPhoto {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();
  protected readonly kinds = PHOTO_KINDS;

  readonly pupilId = input.required<string>();
  readonly changed = output();

  protected readonly data = signal<Response<'photos.pupil'> | null>(null);
  protected readonly problem = signal('');
  protected readonly image = signal<ImageBitmap | null>(null);
  protected readonly isFilming = signal(false);

  constructor() {
    effect((onCleanup) => {
      const id = this.pupilId();
      untracked(() => {
        this.data.set(null);
        this.forget();
      });
      const answer = this.read(id);
      onCleanup(() => answer.unsubscribe());
    });
  }

  protected async open(field: HTMLInputElement) {
    const [file] = field.files ?? [];
    field.value = '';
    if (!file) return;
    this.problem.set('');
    try {
      this.edit(await readImage(file));
    } catch {
      this.problem.set('Ce fichier n’est pas une image que Gadia sait lire.');
    }
  }

  protected edit(image: ImageBitmap) {
    this.isFilming.set(false);
    this.image.set(image);
  }

  protected forget() {
    this.isFilming.set(false);
    this.image.update((image) => {
      image?.close();
      return null;
    });
  }

  protected save(photo: Blob) {
    const params = { id: this.pupilId() };
    const body = photoBody(photo);
    this.change.send(this.api.call('photos.put', { params, body }), () =>
      this.refresh(),
    );
  }

  protected remove() {
    const params = { id: this.pupilId() };
    this.change.send(this.api.call('photos.remove', { params }), () =>
      this.refresh(),
    );
  }

  protected allow(isAllowed: boolean) {
    const body = { pupilIds: [this.pupilId()], isAllowed };
    this.change.send(this.api.call('photos.allow', { body }), () =>
      this.refresh(),
    );
  }

  private refresh() {
    this.forget();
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
