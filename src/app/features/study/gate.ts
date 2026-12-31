import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  AeBadge,
  AeBanner,
  AeEmptyState,
  AeLine,
  AeLines,
  AeLineText,
} from '@gadia/aether-ui';

import { PageLayout } from '@shared/page-layout';
import { listedName } from '@shared/person-name';

import { classOf } from '../absences/absence-texts';
import { writeMinute } from '../timetable/schedule';
import { Answer, PupilSearch } from './pupil-search';

type Outcome = Answer['pupils'][number]['answer'];

const ANSWERS = {
  leave: { text: 'Peut sortir', tone: 'success', icon: 'check-circle' },
  stay: { text: 'Doit rester', tone: 'danger', icon: 'x-circle' },
  ask: {
    text: 'Demandez à la vie scolaire',
    tone: 'warning',
    icon: 'warning-circle',
  },
} as const satisfies Record<Outcome, object>;

/**
 * Whether a pupil can go out now, for who stands at the gate. It never tells why.
 */
@Component({
  selector: 'gadia-gate',
  imports: [
    AeBadge,
    AeBanner,
    AeEmptyState,
    AeLine,
    AeLines,
    AeLineText,
    PageLayout,
    PupilSearch,
  ],
  template: `
    <gadia-page-layout>
      <div class="flex flex-col gap-0.5">
        <h1 class="ae-pagehead__title">Sorties</h1>
        <p class="ae-ui ae-muted">
          Cherchez un élève pour savoir s’il peut sortir maintenant.
        </p>
      </div>
      <gadia-pupil-search
        class="max-w-xl"
        label="Chercher un élève"
        (found)="answer.set($event)"
        (failed)="problem.set($event)"
      />
      @if (problem(); as text) {
        <ae-banner tone="danger">{{ text }}</ae-banner>
      }
      <div aria-live="polite">
        @if (answer(); as known) {
          @if (known.pupils.length) {
            <p class="ae-small ae-muted pb-2">
              À {{ writeMinute(known.minute) }}
            </p>
            <ul aeLines layout="roomy" aria-label="Élèves trouvés">
              @for (one of known.pupils; track one.pupil.id) {
                <li aeLine>
                  <div aeLineText>
                    <p class="ae-body ae-strong">{{ listedName(one.pupil) }}</p>
                    <p class="ae-small ae-muted">{{ classOf(one.pupil) }}</p>
                  </div>
                  <ae-badge
                    [tone]="answers[one.answer].tone"
                    [icon]="answers[one.answer].icon"
                    >{{ answers[one.answer].text }}</ae-badge
                  >
                </li>
              }
            </ul>
            @if (known.hasMore) {
              <p class="ae-ui ae-muted pt-3">
                D’autres élèves ont ce nom. Ajoutez le prénom.
              </p>
            }
          } @else {
            <ae-empty-state
              icon="magnifying-glass"
              heading="Aucun élève trouvé"
            >
              Vérifiez l’orthographe, ou tapez seulement le début du nom.
            </ae-empty-state>
          }
        }
      </div>
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Gate {
  protected readonly answers = ANSWERS;
  protected readonly listedName = listedName;
  protected readonly classOf = classOf;
  protected readonly writeMinute = writeMinute;

  protected readonly answer = signal<Answer | null>(null);
  protected readonly problem = signal('');
}
