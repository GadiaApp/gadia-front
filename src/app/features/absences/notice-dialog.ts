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
  AeBanner,
  AeButton,
  AeFooter,
  AeModal,
  AeSkeletonRows,
} from '@gadia/aether-ui';
import { AeRecipientsSummary } from '@gadia/aether-ui/attendance';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { listedName, nameOf } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import { momentOf, writeMoment } from '../timetable/schedule';
import { ToHandle } from './handle-drawer';

type Preview = Response<'pupil_absences.preview_notices'>;

/**
 * Says who will be warned, then warns them. The mail tells nothing about the absence: the families
 * read it once they are signed in.
 */
@Component({
  selector: 'gadia-notice-dialog',
  imports: [
    AeBanner,
    AeButton,
    AeFooter,
    AeModal,
    AeRecipientsSummary,
    AeSkeletonRows,
  ],
  template: `
    <ae-modal
      heading="Prévenir les familles"
      [description]="description()"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <div class="flex flex-col gap-4">
        @if (change.problem() || problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        @if (preview(); as known) {
          <ae-recipients-summary [people]="people()" />
          @if (known.withoutRecipient.length) {
            <ae-banner tone="warning" heading="Personne à prévenir">
              Aucun responsable n’a d’accès complet pour {{ unreachable() }}.
              Appelez leur famille.
            </ae-banner>
          }
          @if (known.alreadyWarned; as total) {
            <p class="ae-ui">
              {{ counted(total, 'famille a', 'familles ont') }} déjà été
              {{ total > 1 ? 'prévenues' : 'prévenue' }}, et le
              {{ total > 1 ? 'seront' : 'sera' }} de nouveau.
            </p>
          }
          <p class="ae-ui ae-muted">
            Le mail demande de se connecter à Gadia. Il ne donne ni le nom de
            l’élève, ni l’absence.
            @if (known.sentAt; as date) {
              Il partira {{ moment(date) }}.
            }
          </p>
        } @else if (!problem()) {
          <ae-skeleton-rows [rows]="3" />
        }
      </div>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Annuler</button>
        <button
          aeButton
          variant="primary"
          [disabled]="!people().length"
          [loading]="change.sending()"
          (click)="warn()"
        >
          Envoyer le message
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoticeDialog implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown = takeUntilDestroyed<Preview>();
  protected readonly change = injectChange();
  protected readonly counted = counted;

  readonly absences = input.required<ToHandle[]>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly preview = signal<Preview | null>(null);
  protected readonly problem = signal('');

  protected readonly description = computed(() => {
    const names = [
      ...new Set(this.absences().map(({ pupil }) => nameOf(pupil))),
    ];
    return names.length === 1
      ? `Absence de ${names[0]}`
      : `Absences de ${names.length} élèves`;
  });
  protected readonly people = computed(() =>
    (this.preview()?.recipients ?? []).map((one) => ({
      id: one.id,
      name: nameOf(one),
      detail: one.isMailed ? undefined : 'Pas de mail : à lire dans Gadia',
    })),
  );
  protected readonly unreachable = computed(() =>
    listed((this.preview()?.withoutRecipient ?? []).map(listedName)),
  );

  ngOnInit() {
    this.read();
  }

  protected moment(date: string) {
    return writeMoment(date, momentOf(new Date()));
  }

  private seen() {
    return this.absences().map(({ id, handling }) => ({
      id,
      version: handling.version,
    }));
  }

  private read() {
    this.preview.set(null);
    this.problem.set('');
    this.api
      .call('pupil_absences.preview_notices', {
        body: { absences: this.seen() },
      })
      .pipe(this.whileShown)
      .subscribe({
        next: (preview) => this.preview.set(preview),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  /** Somebody can have gained or lost their access since: the list is then read again */
  protected warn() {
    const recipients = this.people().map(({ id }) => id);
    const total = recipients.length;
    this.change.send(
      this.api.call('pupil_absences.warn', {
        body: { absences: this.seen(), recipients },
      }),
      () =>
        this.done.emit(`Message envoyé à ${counted(total, 'responsable')}.`),
      (failure) => {
        if (failure.code === 'E_RECIPIENTS_CHANGED') this.read();
        return describeFailure(failure);
      },
    );
  }
}
