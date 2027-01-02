import {
  ChangeDetectionStrategy,
  Component,
  inject,
  booleanAttribute,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { AeBanner, AeButton } from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';
import { PHOTO_KINDS, photoBody, readImage } from '@shared/photo-file';

import { PhotoEditor } from './photo-editor';
import { PhotoFrame } from './photo-frame';
import { Webcam } from './webcam';

/**
 * Shows the photo of a person, and puts another one or removes it for those who have the right.
 */
@Component({
  selector: 'gadia-photo-changer',
  imports: [AeBanner, AeButton, PhotoEditor, PhotoFrame, Webcam],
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
    } @else {
      <div class="flex flex-wrap items-start gap-6">
        <gadia-photo-frame class="w-[120px]" [photo]="photo()" />
        <div class="flex min-w-0 flex-[1_1_260px] flex-col gap-4">
          @if (!photo()) {
            <p class="ae-ui ae-muted">Pas de photo.</p>
          }
          @if (canChange()) {
            <div class="flex flex-wrap gap-2.5">
              <button aeButton type="button" (click)="file.click()">
                Choisir un fichier
              </button>
              <button aeButton type="button" (click)="isFilming.set(true)">
                Activer la webcam
              </button>
              @if (photo()) {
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
          <ng-content />
        </div>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoChanger {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();
  protected readonly kinds = PHOTO_KINDS;

  readonly personId = input.required<string>();
  readonly photo = input.required<string | null>();
  readonly canChange = input(false, { transform: booleanAttribute });
  readonly changed = output();

  protected readonly problem = signal('');

  /** What was being done for somebody is never done for the next one */
  protected readonly image = linkedSignal<string, ImageBitmap | null>({
    source: this.personId,
    computation: () => null,
  });
  protected readonly isFilming = linkedSignal<string, boolean>({
    source: this.personId,
    computation: () => false,
  });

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
    this.image()?.close();
    this.image.set(null);
    this.isFilming.set(false);
  }

  protected save(photo: Blob) {
    const params = { id: this.personId() };
    const body = photoBody(photo);
    this.change.send(this.api.call('photos.put', { params, body }), () => {
      this.forget();
      this.changed.emit();
    });
  }

  protected remove() {
    const params = { id: this.personId() };
    this.change.send(this.api.call('photos.remove', { params }), () =>
      this.changed.emit(),
    );
  }
}
