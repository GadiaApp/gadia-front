import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeLine,
  AeLines,
  AeLineText,
  AeToaster,
} from '@gadia/aether-ui';

import { listedName, nameOf } from '@shared/person-name';
import { counted } from '@shared/texts';

import { FormFrame } from './form-frame';
import { FormStore } from './form-store';
import { byText, ServedPupil } from './form-texts';
import { TypeAnswer } from './type-answer';

const NO_CLASS = 'Sans classe';

/**
 * The pupils whose sheet has not come back, by class. The pages that nobody could read come first: some
 * of these sheets may be among them.
 */
@Component({
  selector: 'gadia-form-missing',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeEmptyState,
    AeLine,
    AeLines,
    AeLineText,
    FormFrame,
    RouterLink,
    TypeAnswer,
  ],
  providers: [FormStore],
  template: `
    <gadia-form-frame page="manquantes">
      @if (store.form(); as form) {
        @if (!store.missing().length) {
          <ae-empty-state
            icon="check-circle"
            tone="neutral"
            heading="Aucune feuille ne manque"
          >
            Toutes les feuilles sont revenues, ou leur réponse est saisie.
            <a
              aeActions
              aeButton
              variant="primary"
              [routerLink]="['/questionnaires', form.id, 'resultats']"
              >Voir les résultats</a
            >
          </ae-empty-state>
        } @else {
          <ae-banner
            [tone]="unreadable() ? 'warning' : 'info'"
            [heading]="
              counted(
                store.missing().length,
                'feuille manquante',
                'feuilles manquantes'
              ) + '.'
            "
          >
            @if (unreadable()) {
              {{ unreadable() }}. Traitez-les d’abord : vous demanderez moins de
              feuilles.
            } @else {
              Réimprimez-les, ou saisissez la réponse vous-même.
            }
            @if (unreadable()) {
              <a
                aeActions
                aeButton
                size="sm"
                [routerLink]="['/questionnaires', form.id, 'pages']"
                >Voir les pages illisibles</a
              >
            }
          </ae-banner>
          @for (group of groups(); track group.name) {
            <section class="flex flex-col gap-2" [attr.aria-label]="group.name">
              <h2 class="ae-heading">{{ group.name }}</h2>
              <ul aeLines [attr.aria-label]="group.name">
                @for (pupil of group.pupils; track pupil.id) {
                  <li aeLine class="flex-wrap">
                    <span aeLineText>
                      <strong>{{ listedName(pupil) }}</strong>
                      <span class="ae-small ae-muted"
                        >Feuille {{ pupil.sheet.short }}</span
                      >
                    </span>
                    <a
                      aeButton
                      size="sm"
                      icon="printer"
                      download
                      [attr.aria-label]="
                        'Réimprimer la feuille de ' + listedName(pupil)
                      "
                      [href]="'/api/form-sheets/' + pupil.sheet.id + '/file'"
                      >Réimprimer</a
                    >
                    @if (pupil.sheet.isOwnFamily) {
                      <span class="ae-small ae-muted"
                        >Un collègue saisit sa réponse</span
                      >
                    } @else if (!form.closedAt) {
                      <button
                        aeButton
                        size="sm"
                        icon="pencil-simple"
                        [attr.aria-label]="
                          'Saisir la réponse de ' + listedName(pupil)
                        "
                        (click)="typed.set(pupil)"
                      >
                        Saisir la réponse
                      </button>
                    }
                  </li>
                }
              </ul>
            </section>
          }
          @if (typed(); as pupil) {
            <gadia-type-answer
              [form]="form"
              [pupil]="pupil"
              (done)="finish(pupil)"
              (closed)="typed.set(null)"
              (outdated)="renew(pupil)"
            />
          }
        }
      }
    </gadia-form-frame>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormMissing {
  private readonly toaster = inject(AeToaster);
  protected readonly store = inject(FormStore);
  protected readonly counted = counted;
  protected readonly listedName = listedName;

  readonly id = input.required<string>();

  protected readonly typed = signal<ServedPupil | null>(null);
  protected readonly unreadable = computed(() => {
    const count = this.store.unreadable().length;
    return count
      ? counted(count, 'page est illisible', 'pages sont illisibles')
      : '';
  });
  protected readonly groups = computed(() => {
    const groups = new Map<string, ServedPupil[]>();
    for (const pupil of this.store.missing()) {
      const name = pupil.class?.name ?? NO_CLASS;
      groups.set(name, [...(groups.get(name) ?? []), pupil]);
    }
    return [...groups]
      .map(([name, pupils]) => ({ name, pupils }))
      .sort((a, b) => byText(a.name, b.name));
  });

  constructor() {
    effect(() => this.store.id.set(this.id()));
  }

  protected renew(pupil: ServedPupil) {
    this.typed.set(null);
    this.toaster.show(
      `La feuille de ${nameOf(pupil)} a changé entre-temps. Vérifiez si elle manque encore.`,
      { tone: 'warning' },
    );
    this.store.reload();
  }

  protected finish(pupil: ServedPupil) {
    this.typed.set(null);
    this.toaster.show(`Réponse de ${nameOf(pupil)} enregistrée.`, {
      tone: 'success',
    });
    this.store.reload();
  }
}
