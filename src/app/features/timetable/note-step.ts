import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AeBanner,
  AeButton,
  AeField,
  AeInput,
  AeSkeletonRows,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';

import { StepResult } from './lesson-texts';

type Note = Response<'lesson_notes.show'>;

const MOST_LETTERS = 200;

/**
 * Writes the word that the pupils read on a lesson. Its teacher can do it too, without any other
 * right on the lesson.
 */
@Component({
  selector: 'gadia-note-step',
  imports: [AeBanner, AeButton, AeField, AeInput, AeSkeletonRows],
  template: `
    @if (problem() || change.problem(); as text) {
      <ae-banner tone="danger">{{ text }}</ae-banner>
    }
    @if (known(); as found) {
      <ae-field
        label="Mot aux élèves"
        help="Les élèves et leurs responsables le lisent tout de suite sur ce cours. Ils ne reçoivent pas d’alerte."
      >
        <input
          #field
          aeInput
          autocomplete="off"
          placeholder="Apporter la blouse"
          [maxLength]="longest"
          [value]="typed()"
          (input)="typed.set(field.value)"
        />
      </ae-field>
      <div class="flex flex-wrap gap-2">
        <button
          aeButton
          variant="primary"
          [disabled]="!typed().trim() || typed().trim() === found.note"
          [loading]="change.sending()"
          (click)="save(typed().trim())"
        >
          Enregistrer le mot
        </button>
        @if (found.note) {
          <button aeButton [disabled]="change.sending()" (click)="save(null)">
            Effacer le mot
          </button>
        }
      </div>
    } @else if (!problem()) {
      <ae-skeleton-rows />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
})
export class NoteStep implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown = takeUntilDestroyed<Note>();
  protected readonly change = injectChange();
  protected readonly longest = MOST_LETTERS;

  readonly lessonId = input.required<string>();
  readonly done = output<StepResult>();

  /** Null until it is read */
  protected readonly known = signal<Note | null>(null);
  protected readonly typed = signal('');
  protected readonly problem = signal('');

  ngOnInit() {
    this.api
      .call('lesson_notes.show', { params: { id: this.lessonId() } })
      .pipe(this.whileShown)
      .subscribe({
        next: (known) => {
          this.known.set(known);
          this.typed.set(known.note ?? '');
        },
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected save(note: string | null) {
    const params = { id: this.lessonId() };
    const body = { version: this.known()!.version, note };
    this.change.send(
      this.api.call('lesson_notes.update', { params, body }),
      () =>
        this.done.emit({
          text: note ? 'Les élèves voient votre mot.' : 'Le mot est effacé.',
          left: '',
        }),
    );
  }
}
