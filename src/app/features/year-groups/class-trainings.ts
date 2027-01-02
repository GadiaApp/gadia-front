import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import {
  AeBanner,
  AeCard,
  AeLine,
  AeLines,
  AeToggleTiles,
  AeWarning,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';
import { counted } from '@shared/texts';

import { Classes, findHomeless } from './class-texts';
import { GroupsStore } from './groups-store';

/**
 * Which trainings each class takes. It is saved at once: it describes the class, whatever is
 * proposed next.
 */
@Component({
  selector: 'gadia-class-trainings',
  imports: [AeBanner, AeCard, AeLine, AeLines, AeToggleTiles, AeWarning],
  template: `
    <ae-card heading="Les formations de chaque classe">
      <p class="ae-ui ae-muted">
        Un élève ne va que dans une classe de sa formation. Une classe sans
        formation accepte tout le monde. Le choix s’enregistre tout de suite.
      </p>
      @if (change.problem(); as text) {
        <ae-banner tone="danger">{{ text }}</ae-banner>
      }
      <ul aeLines aria-label="Classes et formations">
        @for (one of classes().classes; track one.id) {
          <li aeLine>
            <strong class="ae-ui w-[92px] flex-none">{{ one.name }}</strong>
            <ae-toggle-tiles
              class="min-w-0 flex-1"
              [label]="'Formations de ' + one.name"
              [tiles]="tiles()"
              [value]="chosen()[one.id]"
              [disabled]="change.sending()"
              (valueChange)="save(one.id, $event)"
            />
          </li>
        }
      </ul>
      @for (one of homeless(); track one.id) {
        <ae-warning class="ae-ui" iconSize="sm" role="status">{{
          one.text
        }}</ae-warning>
      }
    </ae-card>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClassTrainings {
  private readonly api = inject(ApiClient);
  private readonly store = inject(GroupsStore);
  protected readonly change = injectChange();

  readonly classes = input.required<Classes>();

  protected readonly tiles = computed(() =>
    this.store.trainings().map(({ id, name }) => ({ value: id, label: name })),
  );

  /** What this page has just saved, without reading the unsaved settings around it again */
  protected readonly chosen = linkedSignal<Record<string, string[]>>(() =>
    Object.fromEntries(
      this.classes().classes.map(({ id, trainingIds }) => [id, trainingIds]),
    ),
  );
  protected readonly homeless = computed(() =>
    findHomeless(this.classes().pupils, Object.values(this.chosen())).map(
      ({ trainingId, count }) => ({
        id: trainingId,
        text: `Aucune classe pour ${this.store.trainingName(trainingId)} : ${counted(count, 'élève resterait', 'élèves resteraient')} sans classe.`,
      }),
    ),
  );

  protected save(id: string, trainingIds: string[]) {
    const call = this.api.call('trainings.set_class', {
      params: { id },
      body: { trainingIds },
    });
    this.change.send(call, () =>
      this.chosen.update((chosen) => ({ ...chosen, [id]: trainingIds })),
    );
  }
}
