import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
} from '@angular/core';
import {
  AeActions,
  AeAvatar,
  AeBadge,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeLine,
  AeLines,
  AeLineText,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import { AeRequestCard } from '@gadia/aether-ui/attendance';

import { Abilities } from '@core/abilities';
import { ApiClient, Response } from '@core/api-client';
import { injectChange } from '@shared/change';
import { formatDay, formatPeriod } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';
import { nameOf } from '@shared/person-name';

import { injectContent } from './content';
import { LoadProblem } from './load-problem';
import { PLAN_NAMES } from './plan-texts';
import {
  ENTRY_NAMES,
  ENTRY_TONES,
  MEASURE_NAMES,
  outcomeTexts,
  whenOf,
} from './record-texts';

type Child = Response<'pupil_record.family'>['children'][number];
type FamilyMeasure = Child['measures'][number];
type FamilyEntry = Child['entries'][number];

/** One thing to read, the same way whatever it is */
export interface Read {
  kind: 'measure' | 'entry';
  id: string;
  version: number;
  heading: string;
  text: string | null;
  details: string[];
  badge: { label: string; tone: 'warning' | 'success' | 'info' | 'neutral' };
  origin: string;
  day: string;
  needsSignature: boolean;
  isSigned: boolean;
  isSignedByMe: boolean;
}

function readMeasure(one: FamilyMeasure): Read {
  const [done, missed] = outcomeTexts(one.type);
  const label = {
    given: 'Donnée',
    prepared: 'Donnée',
    cancelled: 'Annulée',
    done,
    missed,
  }[one.state];
  const tone = { done: 'success', missed: 'warning' } as const;
  return {
    kind: 'measure',
    id: one.id,
    version: one.version,
    heading: MEASURE_NAMES[one.type],
    text: one.reason,
    details: [whenOf(one), one.task ? `À faire : ${one.task}` : ''].filter(
      Boolean,
    ),
    badge: {
      label,
      tone:
        one.state === 'done' || one.state === 'missed'
          ? tone[one.state]
          : 'neutral',
    },
    origin: `${one.decidedBy === 'board' ? 'Conseil de discipline' : nameOf(one.author)}, le ${formatDay(one.givenOn!)}`,
    day: one.givenOn!,
    needsSignature: one.state !== 'cancelled',
    isSigned: one.isSigned,
    isSignedByMe: one.isSignedByMe,
  };
}

const readEntry = (one: FamilyEntry): Read => ({
  kind: 'entry',
  id: one.id,
  version: one.version,
  heading: ENTRY_NAMES[one.kind],
  text: one.text,
  details: [],
  badge: {
    label: ENTRY_NAMES[one.kind],
    tone: ENTRY_TONES[one.kind] as Read['badge']['tone'],
  },
  origin: `${nameOf(one.author)}, le ${formatDay(one.writtenOn)}`,
  day: one.writtenOn,
  needsSignature: one.needsSignature,
  isSigned: one.isSigned,
  isSignedByMe: one.isSignedByMe,
});

/**
 * The notebook of each child, or of the pupil who reads: what the school has written, given and
 * adapted. A guardian says that they have read, which is not the same as agreeing.
 */
@Component({
  selector: 'gadia-family-notebook',
  imports: [
    AeActions,
    AeAvatar,
    AeBadge,
    AeBanner,
    AeButton,
    AeEmptyState,
    AeLine,
    AeLines,
    AeLineText,
    AeRequestCard,
    AeSkeletonRows,
    LoadProblem,
    PageLayout,
  ],
  template: `
    <gadia-page-layout>
      <div class="flex flex-col gap-1.5">
        <h1 class="ae-pagehead__title">
          {{ isPupil() ? 'Mon carnet' : 'Carnet' }}
        </h1>
        <p class="ae-ui ae-muted">
          {{
            isPupil()
              ? 'Ce que l’établissement vous écrit, à vous et à vos responsables.'
              : 'Ce que l’établissement vous écrit au sujet de vos enfants.'
          }}
        </p>
      </div>
      <gadia-load-problem [text]="shown.problem()" (retried)="shown.load()" />
      @if (change.problem(); as text) {
        <ae-banner tone="danger">{{ text }}</ae-banner>
      }
      @if (children(); as list) {
        @for (one of list; track one.pupil.id) {
          <section
            class="flex flex-col gap-3"
            [attr.aria-labelledby]="'child-' + one.pupil.id"
          >
            <div class="flex items-center gap-3" [class.ae-sr]="isPupil()">
              <ae-avatar decorative [name]="nameOf(one.pupil)" />
              <h2 class="ae-heading" [id]="'child-' + one.pupil.id">
                {{ one.pupil.firstName }}
                <span class="ae-ui ae-muted">{{ one.pupil.className }}</span>
              </h2>
            </div>
            @for (read of one.toSign; track read.id) {
              <ae-request-card notice="À lire" [heading]="read.heading">
                <span class="whitespace-pre-line break-words">{{
                  read.text
                }}</span>
                @for (detail of read.details; track detail) {
                  <span class="block">{{ detail }}</span>
                }
                <span class="ae-small ae-muted block">{{ read.origin }}</span>
                <button
                  aeActions
                  aeButton
                  block
                  size="lg"
                  variant="primary"
                  [disabled]="change.sending()"
                  (click)="sign(read)"
                >
                  J’ai lu<span class="ae-sr"> : {{ read.heading }}</span>
                </button>
              </ae-request-card>
            }
            @if (one.others.length) {
              <ul
                aeLines
                layout="roomy"
                [attr.aria-label]="'Carnet de ' + one.pupil.firstName"
              >
                @for (read of one.others; track read.id) {
                  <li aeLine>
                    <div aeLineText>
                      @if (read.kind === 'measure') {
                        <p class="ae-body ae-strong">{{ read.heading }}</p>
                      }
                      @if (read.text) {
                        <p class="ae-body whitespace-pre-line break-words">
                          {{ read.text }}
                        </p>
                      }
                      @for (detail of read.details; track detail) {
                        <p class="ae-small whitespace-pre-line break-words">
                          {{ detail }}
                        </p>
                      }
                      <p class="ae-small ae-muted">{{ read.origin }}</p>
                      <span class="flex flex-wrap gap-2">
                        <ae-badge [tone]="read.badge.tone">{{
                          read.badge.label
                        }}</ae-badge>
                        @if (read.needsSignature) {
                          <ae-badge
                            [tone]="read.isSigned ? 'success' : 'neutral'"
                            >{{ signedText(read) }}</ae-badge
                          >
                        }
                      </span>
                    </div>
                  </li>
                }
              </ul>
            }
            @if (one.plans.length) {
              <h3 class="ae-subheading">Aménagements</h3>
              @for (plan of one.plans; track $index) {
                <div class="ae-card flex flex-col gap-2 p-4">
                  <p class="ae-body ae-strong">{{ planNames[plan.type] }}</p>
                  <p class="ae-small ae-muted">
                    {{ formatPeriod(plan.startsOn, plan.endsOn) }}
                  </p>
                  <ul class="ae-ui list-disc pl-5">
                    @for (text of plan.adjustments; track $index) {
                      <li>{{ text }}</li>
                    }
                  </ul>
                </div>
              }
            }
            @if (
              !one.toSign.length && !one.others.length && !one.plans.length
            ) {
              <div class="ae-card">
                <ae-empty-state icon="check-circle" heading="Rien à lire">
                  Les mots de l’établissement arrivent ici.
                </ae-empty-state>
              </div>
            }
          </section>
        }
      } @else if (!shown.problem()) {
        <ae-skeleton-rows [rows]="4" />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FamilyNotebook implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  private readonly abilities = inject(Abilities);
  protected readonly change = injectChange();
  protected readonly nameOf = nameOf;
  protected readonly formatPeriod = formatPeriod;
  protected readonly planNames = PLAN_NAMES;

  protected readonly isPupil = computed(() => !this.abilities.hasChildren());
  protected readonly shown = injectContent(() =>
    this.api.call('pupil_record.family'),
  );
  protected readonly children = computed(() =>
    this.shown.content()?.children.map((child) => {
      const all = [
        ...child.measures.map(readMeasure),
        ...child.entries.map(readEntry),
      ].sort((one, other) => other.day.localeCompare(one.day));
      const isToSign = (one: Read) =>
        child.canSign && one.needsSignature && !one.isSignedByMe;
      return {
        pupil: child.pupil,
        plans: child.plans,
        toSign: all.filter(isToSign),
        others: all.filter((one) => !isToSign(one)),
      };
    }),
  );

  ngOnInit() {
    this.shown.load();
  }

  protected signedText({ isSigned, isSignedByMe }: Read) {
    if (isSignedByMe) return 'Vous l’avez lu';
    return isSigned ? 'Lu par un responsable' : 'Pas encore lu';
  }

  protected sign({ kind, id, version }: Read) {
    const body = { kind, id, version };
    this.change.send(this.api.call('pupil_record.sign', { body }), () => {
      this.toaster.show('Noté : vous l’avez lu.', { tone: 'success' });
      this.shown.load();
    });
  }
}
