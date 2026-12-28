import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeField,
  AeInput,
  AeLine,
  AeLines,
  AeLineText,
  AePageSection,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { LETTER_KINDS, LetterTemplate } from '@shared/letters';

import { TemplateDrawer } from './template-drawer';

/**
 * What the school writes on paper to the families
 */
@Component({
  selector: 'gadia-letters-form',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeField,
    AeInput,
    AeLine,
    AeLines,
    AeLineText,
    AePageSection,
    AeSkeletonRows,
    TemplateDrawer,
  ],
  template: `
    <ae-page-section
      heading="Courriers"
      detail="Les textes à imprimer pour les familles."
    >
      @if (problem() || change.problem(); as text) {
        <ae-banner tone="danger">
          {{ text }}
          @if (!known()) {
            <button aeActions aeButton size="sm" (click)="load()">
              Réessayer
            </button>
          }
        </ae-banner>
      }
      @if (known(); as list) {
        <form
          class="flex flex-col items-start gap-4"
          (submit)="$event.preventDefault(); save()"
        >
          <ae-field
            class="w-full"
            label="Coordonnées de l’établissement"
            help="Sous son nom, en haut de chaque courrier. Six lignes au plus."
          >
            <textarea
              #head
              aeInput
              rows="4"
              maxlength="500"
              [value]="letterhead()"
              (input)="letterhead.set(head.value)"
            ></textarea>
          </ae-field>
          <button aeButton type="submit" [loading]="change.sending()">
            Enregistrer les coordonnées
          </button>
        </form>
        <h3 class="ae-subheading">Modèles de courriers</h3>
        <ul aeLines aria-label="Modèles de courriers">
          @for (one of list.templates; track one.id) {
            <li aeLine>
              <div aeLineText>
                <p class="ae-body ae-strong">{{ one.name }}</p>
                <p class="ae-small ae-muted">{{ kinds[one.kind] }}</p>
              </div>
              <div
                role="group"
                class="flex flex-wrap gap-2"
                [attr.aria-label]="one.name"
              >
                <button aeButton size="sm" (click)="edited.set(one)">
                  Modifier
                </button>
                <button
                  aeButton
                  size="sm"
                  variant="quiet"
                  [disabled]="change.sending()"
                  (click)="remove(one)"
                >
                  Retirer
                </button>
              </div>
            </li>
          } @empty {
            <li class="ae-ui ae-muted">
              Aucun modèle : personne ne peut faire de courrier.
            </li>
          }
        </ul>
        <button
          aeButton
          icon="plus"
          class="self-start"
          (click)="isAdding.set(true)"
        >
          Ajouter un modèle
        </button>
        @if (isAdding() || edited()) {
          <gadia-template-drawer
            [template]="edited()"
            [variables]="list.variables"
            (done)="finish($event)"
            (closed)="close()"
          />
        }
      } @else if (!problem()) {
        <ae-skeleton-rows [rows]="3" />
      }
    </ae-page-section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LettersForm {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  protected readonly change = injectChange();
  protected readonly kinds = LETTER_KINDS;

  protected readonly known = signal<Response<'letter_templates.index'> | null>(
    null,
  );
  protected readonly letterhead = signal('');
  protected readonly problem = signal('');
  protected readonly isAdding = signal(false);
  protected readonly edited = signal<LetterTemplate | undefined>(undefined);

  constructor() {
    this.load();
  }

  protected load() {
    this.api.call('letter_templates.index').subscribe({
      next: (known) => {
        this.problem.set('');
        if (!this.known()) this.letterhead.set(known.letterhead ?? '');
        this.known.set(known);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected save() {
    const body = { letterhead: this.letterhead().trim() || null };
    this.change.send(
      this.api.call('letter_templates.change_letterhead', { body }),
      () => this.toaster.show('Coordonnées enregistrées.', { tone: 'success' }),
    );
  }

  protected remove({ id }: LetterTemplate) {
    this.change.send(
      this.api.call('letter_templates.remove', { params: { id } }),
      () => this.finish('Modèle retiré.'),
    );
  }

  protected close() {
    this.isAdding.set(false);
    this.edited.set(undefined);
  }

  protected finish(text: string) {
    this.close();
    this.toaster.show(text, { tone: 'success' });
    this.load();
  }
}
