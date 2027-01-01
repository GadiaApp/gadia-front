import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { Router } from '@angular/router';
import { AeBanner, AeButton, AeCard, AeToaster } from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { BrowserPage } from '@core/browser-page';
import { UnsavedWork } from '@core/unsaved-work';
import { injectChange } from '@shared/change';
import { formatDay } from '@shared/dates';
import { counted } from '@shared/texts';

import { FormFields } from './form-fields';
import { FormFrame } from './form-frame';
import { FormStore } from './form-store';
import {
  describeFormFailure,
  draftOf,
  FormDraft,
  PaperForm,
  sentDraft,
} from './form-texts';

/**
 * What a form asks. Once it is on paper, it is only read.
 */
@Component({
  selector: 'gadia-form-questions',
  imports: [AeBanner, AeButton, AeCard, FormFields, FormFrame],
  providers: [FormStore],
  template: `
    <gadia-form-frame page="questionnaire">
      @if (store.form(); as form) {
        @if (form.printedAt) {
          <ae-banner tone="info" heading="Ce questionnaire est imprimé.">
            Il ne change plus : Gadia lit les feuilles telles qu’elles sont.
          </ae-banner>
          <ae-card [heading]="form.question" class="max-w-[46rem]">
            <ul class="ae-ui flex list-disc flex-col gap-1 pl-5">
              @for (option of form.options; track option.id) {
                <li>{{ option.label }}</li>
              }
            </ul>
            <p class="ae-ui ae-muted">{{ rules(form) }}</p>
          </ae-card>
        } @else if (draft(); as written) {
          <gadia-form-fields
            #fields
            [yearId]="form.yearId"
            [levelId]="form.levelId"
            [draft]="written"
            (draftChange)="write($event)"
          >
            <div gadiaEnd class="flex flex-col gap-3">
              @if (change.problem(); as text) {
                <ae-banner tone="danger">{{ text }}</ae-banner>
              }
              <div class="flex flex-wrap gap-2">
                <button
                  aeButton
                  variant="primary"
                  [disabled]="!fields.isComplete()"
                  [loading]="change.sending()"
                  (click)="save(form)"
                >
                  Enregistrer et continuer
                </button>
                <button
                  aeButton
                  variant="danger-quiet"
                  [disabled]="change.sending()"
                  (click)="remove(form)"
                >
                  Supprimer le brouillon
                </button>
              </div>
            </div>
          </gadia-form-fields>
        }
      }
    </gadia-form-frame>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormQuestions {
  private readonly api = inject(ApiClient);
  private readonly page = inject(BrowserPage);
  private readonly router = inject(Router);
  private readonly toaster = inject(AeToaster);
  private readonly work = inject(UnsavedWork);
  protected readonly store = inject(FormStore);
  protected readonly change = injectChange();

  readonly id = input.required<string>();

  protected readonly draft = linkedSignal<FormDraft | null>(() => {
    const form = this.store.form();
    return form && draftOf(form);
  });

  constructor() {
    effect(() => this.store.id.set(this.id()));
  }

  protected rules({ count, isSigned, giveBackTo, giveBackOn }: PaperForm) {
    return [
      `${counted(count, 'case')} par élève`,
      isSigned ? 'signature d’un responsable demandée' : 'sans signature',
      giveBackTo && `à rendre à ${giveBackTo}`,
      giveBackOn && `avant le ${formatDay(giveBackOn)}`,
    ]
      .filter(Boolean)
      .join(', ');
  }

  protected write(draft: FormDraft) {
    this.draft.set(draft);
    this.work.exists.set(true);
  }

  protected save({ id, version }: PaperForm) {
    const draft = this.draft();
    if (!draft) return;
    const call = this.api.call('forms.update', {
      params: { id },
      body: { ...sentDraft(draft), version },
    });
    this.change.send(
      call,
      () => this.leave(`/questionnaires/${id}/impression`),
      describeFormFailure,
    );
  }

  protected remove({ id, title }: PaperForm) {
    if (!this.page.ask(`Supprimer le brouillon « ${title} » ?`)) return;
    this.change.send(
      this.api.call('forms.remove', { params: { id } }),
      () => {
        this.toaster.show('Brouillon supprimé.', { tone: 'success' });
        this.leave('/questionnaires');
      },
      describeFormFailure,
    );
  }

  private leave(address: string) {
    this.work.exists.set(false);
    this.router.navigateByUrl(address);
  }
}
