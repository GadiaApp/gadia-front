import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import {
  AeBadge,
  AeButton,
  AeEmptyState,
  AeLine,
  AeLines,
  AeLineText,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import { map, Observable } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, Response } from '@core/api-client';
import { injectChange } from '@shared/change';
import { formatDay, formatPeriod } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';
import { listedName, nameOf } from '@shared/person-name';

import { classOf } from '../absences/absence-texts';
import { injectContent } from './content';
import { LoadProblem } from './load-problem';
import { PlanDrawer } from './plan-drawer';
import { Plan, PLAN_NAMES } from './plan-texts';
import { RemoveDialog } from './remove-dialog';

type Adapted = Response<'support_plans.adjustments'>['pupils'][number];

interface Shown {
  plans?: Plan[];
  pupils?: Adapted[];
}

/**
 * Adjustments of the pupils: the teachers read what to do in their lessons, and the school life
 * keeps the plans.
 */
@Component({
  selector: 'gadia-adjustments-page',
  imports: [
    AeBadge,
    AeButton,
    AeEmptyState,
    AeLine,
    AeLines,
    AeLineText,
    AeSkeletonRows,
    LoadProblem,
    PageLayout,
    PlanDrawer,
    RemoveDialog,
  ],
  template: `
    <gadia-page-layout>
      <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div class="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
          <h1 class="ae-pagehead__title">Aménagements</h1>
          <p class="ae-ui ae-muted">
            {{
              canManage
                ? 'Les professeurs ne voient que ce qu’ils ont à faire en classe.'
                : 'Ce qu’il faut adapter pour vos élèves. N’en parlez pas devant la classe.'
            }}
          </p>
        </div>
        @if (canManage) {
          <button
            aeButton
            variant="primary"
            icon="plus"
            (click)="isAdding.set(true)"
          >
            Ajouter des aménagements
          </button>
        }
      </div>
      <gadia-load-problem [text]="shown.problem()" (retried)="shown.load()" />
      @if (shown.content(); as known) {
        @if (!known.plans?.length && !known.pupils?.length) {
          <div class="ae-card">
            <ae-empty-state icon="handshake" heading="Aucun aménagement">
              {{
                canManage
                  ? 'Ajoutez ceux d’un élève quand son plan est signé.'
                  : 'Aucun de vos élèves n’en a en ce moment.'
              }}
            </ae-empty-state>
          </div>
        }
        <ul aeLines layout="roomy" aria-label="Aménagements">
          @for (one of known.pupils; track one.pupil.id) {
            <li aeLine>
              <div aeLineText>
                <p class="ae-body ae-strong">
                  {{ listedName(one.pupil) }}
                  <span class="ae-ui ae-muted">{{ classOf(one.pupil) }}</span>
                </p>
                <ul class="ae-ui list-disc pl-5">
                  @for (text of one.adjustments; track $index) {
                    <li>{{ text }}</li>
                  }
                </ul>
              </div>
            </li>
          }
          @for (one of known.plans; track one.id) {
            <li aeLine>
              <div aeLineText>
                <p class="ae-body ae-strong">
                  {{ listedName(one.pupil) }}
                  <span class="ae-ui ae-muted">{{ classOf(one.pupil) }}</span>
                </p>
                <p class="ae-small">
                  {{ names[one.type] }},
                  {{ formatPeriod(one.startsOn, one.endsOn).toLowerCase() }}
                </p>
                <ul class="ae-ui list-disc pl-5">
                  @for (text of one.adjustments; track $index) {
                    <li>{{ text }}</li>
                  }
                </ul>
                <span class="flex flex-wrap gap-2">
                  @if (one.isOver) {
                    <ae-badge>Terminé</ae-badge>
                  } @else if (one.agreedOn) {
                    <ae-badge tone="success"
                      >Accord de la famille le
                      {{ formatDay(one.agreedOn) }}</ae-badge
                    >
                  } @else {
                    <ae-badge tone="warning"
                      >Attend l’accord de la famille</ae-badge
                    >
                  }
                </span>
              </div>
              <div
                role="group"
                class="flex flex-wrap gap-2"
                [attr.aria-label]="nameOf(one.pupil)"
              >
                <button aeButton size="sm" (click)="edited.set(one)">
                  Modifier
                </button>
                <button
                  aeButton
                  size="sm"
                  variant="quiet"
                  (click)="removed.set(one)"
                >
                  Effacer
                </button>
              </div>
            </li>
          }
        </ul>
      } @else if (!shown.problem()) {
        <ae-skeleton-rows [rows]="5" />
      }
    </gadia-page-layout>
    @if (isAdding() || edited()) {
      <gadia-plan-drawer
        [plan]="edited()"
        (done)="finish($event)"
        (closed)="close()"
      />
    }
    @if (removed(); as one) {
      <gadia-remove-dialog
        heading="Effacer ces aménagements"
        verb="Effacer"
        [problem]="change.problem()"
        [sending]="change.sending()"
        (confirmed)="remove(one)"
        (closed)="close()"
      >
        Les professeurs et la famille ne les verront plus. Si le plan est
        simplement terminé, changez plutôt sa date de fin.
      </gadia-remove-dialog>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdjustmentsPage implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  protected readonly canManage = inject(Abilities).can('support.manage');
  protected readonly change = injectChange();
  protected readonly names = PLAN_NAMES;
  protected readonly nameOf = nameOf;
  protected readonly listedName = listedName;
  protected readonly classOf = classOf;
  protected readonly formatDay = formatDay;
  protected readonly formatPeriod = formatPeriod;

  protected readonly isAdding = signal(false);
  protected readonly edited = signal<Plan | undefined>(undefined);
  protected readonly removed = signal<Plan | null>(null);
  protected readonly shown = injectContent((): Observable<Shown> =>
    this.canManage
      ? this.api.call('support_plans.index')
      : this.api
          .call('support_plans.adjustments')
          .pipe(map(({ pupils }) => ({ pupils }))),
  );

  ngOnInit() {
    this.shown.load();
  }

  protected remove({ id, version }: Plan) {
    const sent = { params: { id }, body: { version } };
    this.change.send(this.api.call('support_plans.remove', sent), () =>
      this.finish('Aménagements effacés.'),
    );
  }

  protected close() {
    this.change.problem.set('');
    this.isAdding.set(false);
    this.edited.set(undefined);
    this.removed.set(null);
  }

  protected finish(text: string) {
    this.close();
    this.toaster.show(text, { tone: 'success' });
    this.shown.load();
  }
}
