import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeChoiceList,
  AeField,
  AeFileDrop,
  AeInput,
  AeStepForm,
} from '@gadia/aether-ui';
import { Observable, of, switchMap, tap } from 'rxjs';

import { ApiClient, ApiFailure, isDown } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';

import {
  Child,
  documentProblem,
  DOCUMENTS,
  FamilyAbsence,
  FamilyReason,
  hoursOf,
  OTHER,
  Statement,
} from './family-texts';

const LONGEST = 1000;
const LAST_STEP = 3;

/**
 * Explains an absence to the school, one question at a time. The message leaves first, then its
 * document: when only the document is lost, sending again does not write the message twice.
 */
@Component({
  selector: 'gadia-justify-form',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeChoiceList,
    AeField,
    AeFileDrop,
    AeInput,
    AeStepForm,
  ],
  template: `
    <ae-step-form
      class="mx-auto max-w-2xl"
      [heading]="statement() ? 'Ajouter un document' : 'Justifier une absence'"
      [about]="about()"
      [question]="question()"
      [step]="statement() ? 1 : step()"
      [steps]="statement() ? 1 : 3"
      [action]="action()"
      [ready]="isReady()"
      [sending]="change.sending()"
      [error]="isNetworkLost() ? lostText() : undefined"
      (next)="next()"
      (back)="step.set(step() - 1)"
      (closed)="leave()"
    >
      @if (!isNetworkLost() && change.problem()) {
        <ae-banner tone="danger">{{ change.problem() }}</ae-banner>
      }
      @if (absence().message; as asked) {
        <ae-banner tone="info" heading="L’établissement demande une précision">
          {{ asked }}
        </ae-banner>
      }
      @switch (step()) {
        @case (1) {
          @if (problem()) {
            <ae-banner tone="danger">
              {{ problem() }}
              <button
                aeActions
                aeButton
                size="sm"
                type="button"
                (click)="load()"
              >
                Réessayer
              </button>
            </ae-banner>
          }
          <ae-choice-list
            label="Motif"
            [options]="choices()"
            [(value)]="chosen"
          />
        }
        @case (2) {
          <ae-field
            [label]="
              isTextNeeded()
                ? 'Une phrase suffit'
                : 'Une phrase suffit, facultatif'
            "
            help="Inutile de donner des détails de santé."
          >
            <textarea
              #typed
              aeInput
              rows="4"
              [maxLength]="longest"
              [value]="text()"
              (input)="text.set(typed.value)"
            ></textarea>
          </ae-field>
        }
        @default {
          <div class="flex flex-col gap-3">
            <ae-file-drop
              label="Ajouter une photo ou un PDF"
              hint="Facultatif, 10 Mo au plus"
              [accept]="documents"
              (picked)="pick($event[0])"
              (refused)="refuse()"
            />
            @if (fileProblem(); as text) {
              <p role="alert" class="ae-error">{{ text }}</p>
            }
            @if (file(); as chosenFile) {
              <div class="flex flex-wrap items-center justify-between gap-2">
                <p class="ae-ui min-w-0 break-words">{{ chosenFile.name }}</p>
                <button
                  aeButton
                  size="sm"
                  type="button"
                  (click)="file.set(null)"
                >
                  Retirer
                </button>
              </div>
            }
            <p class="ae-small ae-muted">
              N’envoyez pas de certificat médical, sauf si l’établissement le
              demande.
            </p>
            @if (recap(); as said) {
              <p class="ae-ui whitespace-pre-line break-words">{{ said }}</p>
            }
          </div>
        }
      }
    </ae-step-form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JustifyForm implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown = takeUntilDestroyed<{
    reasons: FamilyReason[];
  }>();
  protected readonly change = injectChange();
  protected readonly longest = LONGEST;
  protected readonly documents = DOCUMENTS;

  readonly child = input.required<Child>();
  readonly absence = input.required<FamilyAbsence>();

  /** A message already sent, that only misses its document */
  readonly statement = input<Statement>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly step = signal(1);
  protected readonly chosen = signal<string | null>(null);
  protected readonly text = signal('');
  protected readonly file = signal<File | null>(null);
  protected readonly fileProblem = signal<string | undefined>(undefined);
  protected readonly isNetworkLost = signal(false);
  protected readonly problem = signal('');
  private readonly reasons = signal<FamilyReason[]>([]);

  /** Once the message is received, only its document is left to send */
  private readonly sentId = signal<string | null>(null);

  protected readonly choices = computed(() => [
    ...this.reasons().map(({ id, name }) => ({ value: id, label: name })),
    { value: OTHER, label: 'Autre raison' },
  ]);
  protected readonly about = computed(
    () => `${this.child().pupil.firstName}, ${this.hours()}`,
  );
  protected readonly question = computed(
    () =>
      [
        'Quel est le motif ?',
        'Que s’est-il passé ?',
        'Un document à joindre ?',
      ][this.step() - 1],
  );
  protected readonly isTextNeeded = computed(() => this.chosen() === OTHER);
  protected readonly isReady = computed(() => {
    if (this.statement()) return this.file() !== null;
    if (this.step() === 1) return this.chosen() !== null;
    return !this.isTextNeeded() || this.text().trim() !== '';
  });
  protected readonly action = computed(() => {
    if (this.step() === LAST_STEP)
      return this.isNetworkLost() ? 'Réessayer' : 'Envoyer à l’établissement';
    return this.step() === 1 && !this.chosen()
      ? 'Choisissez un motif'
      : 'Continuer';
  });
  protected readonly lostText = computed(() =>
    this.sentId()
      ? 'Votre message est reçu, mais pas le document'
      : 'Le justificatif n’est pas parti',
  );
  protected readonly recap = computed(() => {
    if (this.statement()) return '';
    const reason = this.reasons().find(({ id }) => id === this.chosen())?.name;
    return [reason && `Motif : ${reason}`, this.text().trim()]
      .filter(Boolean)
      .join('\n');
  });

  ngOnInit() {
    const known = this.statement();
    if (known) {
      this.sentId.set(known.id);
      this.step.set(LAST_STEP);
    } else this.load();
  }

  private hours() {
    const hours = hoursOf(this.absence());
    return hours.charAt(0).toLowerCase() + hours.slice(1);
  }

  protected load() {
    this.problem.set('');
    this.api
      .call('family_attendance.reasons')
      .pipe(this.whileShown)
      .subscribe({
        next: ({ reasons }) => this.reasons.set(reasons),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  /** The message can be received already, even when its document is not */
  protected leave() {
    if (this.sentId() && !this.statement())
      return this.done.emit('Message envoyé, sans le document.');
    this.closed.emit();
  }

  protected pick(file: File) {
    const problem = documentProblem(file);
    this.fileProblem.set(problem);
    if (!problem) this.file.set(file);
  }

  protected refuse() {
    this.fileProblem.set('Envoyez une photo (JPEG, PNG ou WebP) ou un PDF.');
  }

  protected next() {
    if (this.step() < LAST_STEP) return this.step.update((step) => step + 1);
    this.isNetworkLost.set(false);
    this.change.send(
      this.sendMessage().pipe(switchMap((id) => this.sendDocument(id))),
      () =>
        this.done.emit(
          this.statement() ? 'Document envoyé.' : 'Justificatif envoyé.',
        ),
      (failure) => {
        this.isNetworkLost.set(isDown(failure));
        const reason = describeFailure(failure);
        return this.sentId()
          ? `Votre message est reçu, mais pas le document. ${reason}`
          : reason;
      },
    );
  }

  private sendMessage(): Observable<string> {
    const known = this.sentId();
    if (known) return of(known);
    const { date, startMinute, endMinute } = this.absence();
    const chosen = this.chosen();
    return this.api
      .call('family_attendance.create', {
        params: { id: this.child().pupil.id },
        body: {
          startsOn: date,
          startMinute,
          endsOn: date,
          endMinute,
          reasonId: chosen === OTHER ? null : chosen,
          text: this.text().trim() || null,
        },
      })
      .pipe(
        tap(({ id }) => this.sentId.set(id)),
        switchMap(({ id }) => of(id)),
      );
  }

  private sendDocument(id: string): Observable<unknown> {
    const file = this.file();
    if (!file) return of(null);
    const body = new FormData();
    body.append('file', file);
    return this.api.call('family_attendance.attach', { params: { id }, body });
  }
}
