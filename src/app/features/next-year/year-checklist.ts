import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeButton,
  AeChecklist,
  AeChecklistItem,
  IconName,
} from '@gadia/aether-ui';

import { Response } from '@core/api-client';
import { counted } from '@shared/texts';

export type Preparation = Response<'next_year.preparation'>;

/** Pupils to place who most likely stay: those of the last level leave */
const countStaying = ({ toPlace, lastLevel }: Preparation) =>
  toPlace - (lastLevel?.toPlace ?? 0);

/** Whether nothing is left to do before the first day */
export const isReady = (state: Preparation) =>
  state.classes > 0 &&
  state.placed > 0 &&
  state.courses > 0 &&
  countStaying(state) === 0 &&
  state.coursesWithTeacher === state.courses &&
  state.accountsToActivate === 0;

interface Step {
  icon: IconName;
  name: string;
  state: string;
  detail: string;
  progress?: number;
  action: {
    label: string;
    link: string;
    query: Record<string, string>;
    isMain: boolean;
  } | null;
}

/**
 * What is ready for the year to come, and where to go for the rest.
 */
@Component({
  selector: 'gadia-year-checklist',
  imports: [AeActions, AeButton, AeChecklist, AeChecklistItem, RouterLink],
  template: `
    <ae-checklist>
      @for (step of steps(); track step.name) {
        <ae-checklist-item
          [icon]="step.icon"
          [heading]="step.name"
          [state]="step.state"
          [detail]="step.detail"
          [progress]="step.progress"
        >
          @if (step.action; as action) {
            <a
              aeActions
              aeButton
              class="max-md:w-full"
              [variant]="action.isMain ? 'primary' : 'secondary'"
              [routerLink]="action.link"
              [queryParams]="action.query"
              >{{ action.label }}</a
            >
          }
        </ae-checklist-item>
      }
    </ae-checklist>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class YearChecklist {
  readonly yearId = input.required<string>();
  readonly state = input.required<Preparation>();

  protected readonly steps = computed<Step[]>(() => {
    const state = this.state();
    return [
      this.describePlaces(state),
      this.describeSpecialties(),
      this.describeClasses(),
      this.describePupils(state),
      this.describeCourses(state),
      this.describeAccounts(state),
    ];
  });

  private describePlaces({ classes, groups }: Preparation): Step {
    return {
      icon: 'chalkboard-teacher',
      name: 'Classes et groupes',
      state: `${counted(classes, 'classe')}, ${counted(groups, 'groupe')}`,
      detail: classes
        ? 'Vous pouvez encore en créer, en renommer ou en supprimer.'
        : 'Recopiez celles de l’année en cours, ou créez-les.',
      action: {
        label: 'Voir les classes',
        link: '/classes',
        query: { annee: this.yearId() },
        isMain: !classes,
      },
    };
  }

  private describeSpecialties(): Step {
    return {
      icon: 'clipboard-text',
      name: 'Options et spécialités',
      state: 'Ce que chaque élève suivra',
      detail:
        'En première et en terminale, Gadia propose aussi les groupes de spécialité.',
      action: {
        label: 'Voir les vœux et les options',
        link: '/annee/preparer/groupes/voeux',
        query: { annee: this.yearId() },
        isMain: false,
      },
    };
  }

  private describeClasses(): Step {
    return {
      icon: 'users-three',
      name: 'Classes',
      state: 'Qui va dans quelle classe',
      detail:
        'Gadia propose des classes d’après les options et vos souhaits, et vous décidez.',
      action: {
        label: 'Préparer les classes',
        link: '/annee/preparer/groupes/classes',
        query: { annee: this.yearId() },
        isMain: false,
      },
    };
  }

  private describePupils(state: Preparation): Step {
    const { classes, placed, toPlace, lastLevel } = state;
    const isOver = countStaying(state) === 0;
    const leaving = lastLevel?.toPlace
      ? `${lastLevel.toPlace} ${lastLevel.toPlace > 1 ? 'sont' : 'est'} en ${lastLevel.name} cette année. Gadia ne sait pas qui quitte l’établissement : les élèves qui partent restent dans ce nombre, et c’est normal.`
      : '';
    return {
      icon: 'student',
      name: 'Élèves',
      state: `${counted(placed, 'placé')}, ${toPlace ? `${toPlace} encore à placer` : 'aucun à placer'}`,
      detail:
        leaving || (toPlace ? 'Choisissez leur classe de la rentrée.' : ''),
      action: classes
        ? {
            label: isOver ? 'Voir les élèves' : 'Placer des élèves',
            link: '/annee/preparer/eleves',
            query: { annee: this.yearId() },
            isMain: !isOver,
          }
        : null,
    };
  }

  private describeCourses({ courses, coursesWithTeacher }: Preparation): Step {
    const missing = courses - coursesWithTeacher;
    return {
      icon: 'book-open-text',
      name: 'Enseignements avec professeur',
      state: courses ? `${coursesWithTeacher} sur ${courses}` : 'Aucun',
      detail: !courses
        ? 'Aucun enseignement n’est encore créé.'
        : missing
          ? `${missing} ${missing > 1 ? 'n’ont' : 'n’a'} pas encore de professeur.`
          : 'Tous ont un professeur.',
      progress: courses ? (coursesWithTeacher / courses) * 100 : undefined,
      action: {
        label: missing ? 'Choisir les professeurs' : 'Voir les enseignements',
        link: '/enseignements',
        query: { annee: this.yearId(), ...(missing && { voir: 'sans' }) },
        isMain: false,
      },
    };
  }

  private describeAccounts({ placed, accountsToActivate }: Preparation): Step {
    const detail = placed
      ? 'Tous les comptes sont activés.'
      : 'Placez d’abord des élèves.';
    return {
      icon: 'key',
      name: 'Comptes jamais activés',
      state: accountsToActivate ? String(accountsToActivate) : 'Aucun',
      detail: accountsToActivate
        ? 'Les feuilles sortent rangées par classe de la rentrée.'
        : detail,
      action: accountsToActivate
        ? {
            label: 'Imprimer les codes',
            link: '/personnes',
            query: { rentree: this.yearId() },
            isMain: false,
          }
        : null,
    };
  }
}
