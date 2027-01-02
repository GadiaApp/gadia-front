import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { AeBanner, AeButton } from '@gadia/aether-ui';

/**
 * Takes a photo with the camera of the computer or of the tablet. The camera stops with it.
 */
@Component({
  selector: 'gadia-webcam',
  imports: [AeBanner, AeButton],
  template: `
    <div class="flex flex-col gap-4">
      @if (isRefused()) {
        <ae-banner tone="warning" heading="La webcam ne répond pas.">
          Autorisez-la dans votre navigateur, puis réessayez. Vous pouvez aussi
          choisir un fichier.
        </ae-banner>
      }
      <video
        #screen
        class="max-h-[60vh] w-full rounded-control bg-surface-sunken"
        aria-label="Image de la webcam"
        autoplay
        muted
        playsinline
        (loadeddata)="isReady.set(true)"
      ></video>
      <div class="flex flex-wrap justify-end gap-3">
        <button aeButton type="button" (click)="cancelled.emit()">
          Annuler
        </button>
        <button
          aeButton
          variant="primary"
          type="button"
          [disabled]="!isReady()"
          (click)="take()"
        >
          Prendre la photo
        </button>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Webcam {
  readonly taken = output<ImageBitmap>();
  readonly cancelled = output();

  protected readonly isReady = signal(false);
  protected readonly isRefused = signal(false);
  private readonly screen =
    viewChild.required<ElementRef<HTMLVideoElement>>('screen');
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    void this.start();
  }

  protected async take() {
    this.taken.emit(await createImageBitmap(this.screen().nativeElement));
  }

  private async start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 960 } },
      });
      const stop = () => stream.getTracks().forEach((track) => track.stop());
      if (this.destroyRef.destroyed) return stop();
      this.destroyRef.onDestroy(stop);
      this.screen().nativeElement.srcObject = stream;
    } catch {
      this.isRefused.set(true);
    }
  }
}
