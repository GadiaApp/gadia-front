import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { AeButton } from '@gadia/aether-ui';

import {
  drawPhoto,
  PHOTO,
  Retouch,
  saveCanvas,
  UNTOUCHED,
} from '@shared/photo-file';

type Slider = Exclude<keyof Retouch, 'turns'>;

const SLIDERS: { key: Slider; label: string; min: number; max: number }[] = [
  { key: 'zoom', label: 'Zoom', min: 1, max: 4 },
  { key: 'across', label: 'De gauche à droite', min: -1, max: 1 },
  { key: 'down', label: 'De haut en bas', min: -1, max: 1 },
  { key: 'brightness', label: 'Luminosité', min: -50, max: 50 },
  { key: 'contrast', label: 'Contraste', min: -50, max: 50 },
];
const STEPS = 100;

/**
 * Turns, cuts and lightens an image until it makes a good photo.
 */
@Component({
  selector: 'gadia-photo-editor',
  imports: [AeButton],
  template: `
    <div class="flex flex-wrap items-start gap-6">
      <canvas
        #canvas
        class="w-[175px] rounded-control border border-border"
        role="img"
        aria-label="Aperçu de la photo"
        [width]="size.width"
        [height]="size.height"
      ></canvas>
      <div class="flex min-w-0 flex-[1_1_220px] flex-col gap-3">
        @for (one of sliders; track one.key) {
          <label class="ae-ui flex min-h-11 flex-col gap-1">
            {{ one.label }}
            <input
              #range
              type="range"
              [min]="one.min"
              [max]="one.max"
              [step]="(one.max - one.min) / steps"
              [value]="retouch()[one.key]"
              (input)="change(one.key, range.valueAsNumber)"
            />
          </label>
        }
        <div class="flex flex-wrap gap-2">
          <button aeButton size="sm" type="button" (click)="turn()">
            Tourner
          </button>
          <button aeButton size="sm" type="button" (click)="reset()">
            Annuler les retouches
          </button>
        </div>
      </div>
    </div>
    <div class="mt-5 flex flex-wrap justify-end gap-3">
      <button aeButton type="button" (click)="cancelled.emit()">Annuler</button>
      <button
        aeButton
        variant="primary"
        type="button"
        [loading]="sending()"
        (click)="finish()"
      >
        Enregistrer la photo
      </button>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoEditor {
  readonly image = input.required<ImageBitmap>();
  readonly sending = input(false);
  readonly finished = output<Blob>();
  readonly cancelled = output();

  protected readonly size = PHOTO;
  protected readonly sliders = SLIDERS;
  protected readonly steps = STEPS;
  protected readonly retouch = signal<Retouch>(UNTOUCHED);
  private readonly canvas =
    viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  constructor() {
    effect(() =>
      drawPhoto(this.canvas().nativeElement, this.image(), this.retouch()),
    );
  }

  protected change(key: Slider, value: number) {
    this.retouch.update((retouch) => ({ ...retouch, [key]: value }));
  }

  protected turn() {
    this.retouch.update((retouch) => ({
      ...retouch,
      turns: (retouch.turns + 1) % 4,
    }));
  }

  protected reset() {
    this.retouch.set(UNTOUCHED);
  }

  protected async finish() {
    this.finished.emit(await saveCanvas(this.canvas().nativeElement));
  }
}
