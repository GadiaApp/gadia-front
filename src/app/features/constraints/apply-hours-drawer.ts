import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeFooter,
  AeModal,
  AeToaster,
} from '@gadia/aether-ui';

import { counted } from '@shared/texts';

import { HoursRule } from './hours-plan';
import { Named, RulesStore, TargetKind } from './rules-store';
import { TargetPicker } from './target-picker';

/** How each kind of target is called on the page */
export const TARGET_WORDS: Record<
  TargetKind,
  { one: string; many: string; search: string; heading: string }
> = {
  teacher: {
    one: 'professeur',
    many: 'professeurs',
    search: 'Chercher un professeur ou une matière',
    heading: 'Professeurs',
  },
  group: {
    one: 'classe ou groupe',
    many: 'classes ou groupes',
    search: 'Chercher une classe ou un groupe',
    heading: 'Classes et groupes',
  },
  room: {
    one: 'salle',
    many: 'salles',
    search: 'Chercher une salle',
    heading: 'Salles',
  },
};

/**
 * Gives the hours of somebody to several others, in place of theirs.
 */
@Component({
  selector: 'gadia-apply-hours-drawer',
  imports: [AeBanner, AeButton, AeFooter, AeModal, TargetPicker],
  template: `
    <ae-modal
      placement="side"
      heading="Appliquer à plusieurs"
      [description]="'Les mêmes indisponibilités que ' + target().name"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <gadia-target-picker
        [label]="words().heading"
        [searchLabel]="words().search"
        [targets]="others()"
        [(chosen)]="chosen"
      />
      <div aeFooter class="flex flex-col gap-3">
        @if (problem()) {
          <ae-banner tone="danger">{{ problem() }}</ae-banner>
        }
        <p role="status" class="ae-ui">{{ consequence() }}</p>
        <div class="flex flex-wrap gap-2">
          <button
            aeButton
            variant="primary"
            [disabled]="!chosen().length"
            [loading]="sending()"
            (click)="apply()"
          >
            Appliquer
          </button>
          <button aeButton variant="quiet" (click)="closed.emit()">
            Annuler
          </button>
        </div>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApplyHoursDrawer {
  private readonly store = inject(RulesStore);
  private readonly toaster = inject(AeToaster);

  readonly target = input.required<Named>();
  readonly hours = input.required<HoursRule[]>();
  readonly closed = output<void>();

  protected readonly chosen = signal<string[]>([]);
  protected readonly sending = signal(false);
  protected readonly problem = signal('');
  protected readonly words = computed(() => TARGET_WORDS[this.target().kind]);
  protected readonly others = computed(() => {
    const { kind, id } = this.target();
    return this.store
      .targets()
      .filter((one) => one.kind === kind && one.id !== id && one.canHave);
  });

  protected readonly consequence = computed(() => {
    const ids = this.chosen();
    if (!ids.length) return '';
    const { kind } = this.target();
    const { one, many } = this.words();
    const replaced = ids.filter(
      (id) => this.store.hoursOf({ kind, id }).length,
    ).length;
    const change = `${counted(ids.length, one, many)} ${ids.length > 1 ? 'vont' : 'va'} changer.`;
    if (!replaced) return change;
    return `${change} Les indisponibilités déjà données à ${replaced > 1 ? `${replaced} d’entre eux` : 'l’un d’eux'} seront remplacées.`;
  });

  protected apply() {
    const ids = this.chosen();
    const { one, many } = this.words();
    this.problem.set('');
    this.sending.set(true);
    this.store.flush();
    this.store.sendHours(this.target().kind, ids, this.hours(), {
      done: () => {
        this.toaster.show(
          `Indisponibilités données à ${counted(ids.length, one, many)}.`,
          { tone: 'success' },
        );
        this.closed.emit();
      },
      fail: (text) => {
        this.sending.set(false);
        this.problem.set(text);
      },
    });
  }
}
