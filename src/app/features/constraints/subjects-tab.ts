import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import {
  AeBadge,
  AeButton,
  AeIconButton,
  AeInlineQuestion,
  AeLine,
  AeLines,
  AeLineText,
  AeToaster,
} from '@gadia/aether-ui';

import { Issue } from '../building/draft-texts';
import { BrokenLessons } from './broken-lessons';
import { PlacesForm } from './places-form';
import { GAPS, groupLimits, sayGap } from './rule-texts';
import { RulesStore } from './rules-store';
import { SubjectRuleDrawer } from './subject-rule-drawer';

const CODES: Issue['code'][] = [
  'subject_day',
  'gap_before',
  'gap_day',
  'gap_half_day',
  'gap_no_follow',
  'gap_two_days',
  'lunch',
  'travel',
];

/**
 * What the subjects of a class have to respect, with the meal and the way between two sites.
 */
@Component({
  selector: 'gadia-subjects-tab',
  imports: [
    AeBadge,
    AeButton,
    AeIconButton,
    AeInlineQuestion,
    AeLine,
    AeLines,
    AeLineText,
    BrokenLessons,
    PlacesForm,
    SubjectRuleDrawer,
  ],
  template: `
    <gadia-broken-lessons [codes]="codes" />
    <div class="flex flex-wrap items-start gap-5">
      <section
        class="ae-card min-w-0 flex-[1_1_32rem] gap-3"
        aria-labelledby="subjects"
      >
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 id="subjects" class="ae-heading">Règles entre matières</h2>
          @if (canChange()) {
            <button aeButton size="sm" icon="plus" (click)="isAdding.set(true)">
              Ajouter une règle
            </button>
          }
        </div>
        <ul aeLines>
          @for (rule of rules(); track rule.key) {
            <li aeLine>
              @if (removing() === rule.key) {
                <ae-inline-question
                  class="w-full"
                  question="Retirer cette règle ?"
                  [detail]="rule.title + ' : ' + rule.detail"
                  tone="danger"
                  action="Retirer"
                  [sending]="store.saving()"
                  (kept)="removing.set('')"
                  (confirmed)="remove(rule)"
                />
              } @else {
                <div aeLineText>
                  <strong class="ae-ui">{{ rule.title }}</strong>
                  <span class="ae-small ae-muted">{{ rule.detail }}</span>
                </div>
                @if (rule.isRequired) {
                  <ae-badge tone="accent" icon="lock-simple">
                    Obligatoire
                  </ae-badge>
                } @else {
                  <ae-badge tone="warning" icon="hand-palm">Souhaité</ae-badge>
                }
                @if (canChange()) {
                  <button
                    aeIconButton
                    icon="trash"
                    [label]="'Retirer : ' + rule.title + ', ' + rule.detail"
                    (click)="removing.set(rule.key)"
                  ></button>
                }
              }
            </li>
          } @empty {
            <li aeLine class="ae-ui ae-muted">
              Aucune règle. Par exemple : une seule fois par jour, ou un jour
              d’écart entre deux langues.
            </li>
          }
        </ul>
      </section>
      <gadia-places-form
        class="min-w-0 flex-[1_1_20rem]"
        [canChange]="canChange()"
      />
    </div>
    @if (isAdding()) {
      <gadia-subject-rule-drawer (closed)="isAdding.set(false)" />
    }
  `,
  host: { class: 'flex flex-col gap-5' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubjectsTab {
  protected readonly store = inject(RulesStore);
  private readonly toaster = inject(AeToaster);
  protected readonly codes = CODES;

  readonly canChange = input(true);

  private readonly places = viewChild(PlacesForm);
  readonly isChanged = computed(() => !!this.places()?.isChanged());
  protected readonly isAdding = signal(false);
  protected readonly removing = signal('');

  protected readonly rules = computed(() => {
    const { subjectLimits = [], gaps = [] } = this.store.rules() ?? {};
    const names = new Map(this.store.subjects().map((one) => [one.id, one]));
    const subjectName = (id: string) => names.get(id)?.name ?? 'Une matière';
    const groupName = (id: string) =>
      this.store.nameOf({ kind: 'group', id }) ?? 'une classe';
    const perDay = groupLimits(subjectLimits, subjectName, groupName).map(
      ({ limits, ...rule }) => ({
        ...rule,
        left: {
          limits: subjectLimits.filter((one) => !limits.includes(one)),
          gaps,
        },
      }),
    );
    const between = gaps.map((gap) => ({
      title: GAPS.find(({ kind }) => kind === gap.kind)!.label,
      detail: sayGap(gap, subjectName),
      isRequired: gap.isRequired,
      left: {
        limits: subjectLimits,
        gaps: gaps.filter((one) => one !== gap),
      },
    }));
    return [...perDay, ...between].map((rule) => ({
      ...rule,
      key: `${rule.title} ${rule.detail} ${rule.isRequired}`,
    }));
  });

  protected remove({ left }: ReturnType<typeof this.rules>[number]) {
    this.store.sendSubjects(left, {
      done: () => {
        this.removing.set('');
        this.toaster.show('Règle retirée.', { tone: 'success' });
      },
      fail: (text) => this.store.problem.set(text),
    });
  }
}
