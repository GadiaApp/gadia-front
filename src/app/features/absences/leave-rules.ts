import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeBreadcrumbs,
  AeBulkActionBar,
  AeButton,
  AeCell,
  AeDataTable,
  AeField,
  AeInput,
  AeLine,
  AeLines,
  AeLineText,
  AeSkeletonRows,
  AeToaster,
  isWideScreen,
  TableColumn,
} from '@gadia/aether-ui';
import { Subscription } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { LeaveRow, permissionText, regimeText } from '@shared/leave-texts';
import { PageLayout } from '@shared/page-layout';
import { listedName, nameOf } from '@shared/person-name';

import { LeaveDrawer } from './leave-drawer';

type Row = LeaveRow & { id: string };

const COLUMNS: TableColumn[] = [
  { key: 'name', label: 'Élève', pinned: true },
  { key: 'regime', label: 'Régime' },
  { key: 'permission', label: 'Autorisation de sortie' },
];

/**
 * Where the pupils of a class eat, and when they can go out
 */
@Component({
  selector: 'gadia-leave-rules',
  imports: [
    AeActions,
    AeBanner,
    AeBreadcrumbs,
    AeBulkActionBar,
    AeButton,
    AeCell,
    AeDataTable,
    AeField,
    AeInput,
    AeLine,
    AeLines,
    AeLineText,
    AeSkeletonRows,
    LeaveDrawer,
    PageLayout,
  ],
  template: `
    <gadia-page-layout>
      <div class="flex flex-col gap-1.5">
        <ae-breadcrumbs [items]="path" />
        <h1 class="ae-pagehead__title">Régimes et sorties</h1>
        <p class="ae-ui ae-muted">
          Un élève sans autorisation notée reste dans l’établissement jusqu’à
          son dernier cours.
        </p>
      </div>
      <ae-field class="max-w-xs" label="Classe">
        <select #group aeInput (change)="choose(group.value)">
          <option value="" [selected]="!classe()">Choisissez une classe</option>
          @for (one of classes(); track one.id) {
            <option [value]="one.id" [selected]="one.id === classe()">
              {{ one.name }}
            </option>
          }
        </select>
      </ae-field>
      @if (problem(); as text) {
        <ae-banner tone="danger">
          {{ text }}
          <button aeActions aeButton size="sm" (click)="load()">
            Réessayer
          </button>
        </ae-banner>
      }
      @if (rows(); as list) {
        @if (isWide()) {
          <ae-bulk-action-bar
            [count]="chosen().length"
            (cleared)="selected.set([])"
          >
            <button
              aeButton
              size="sm"
              variant="primary"
              (click)="changed.set(chosen())"
            >
              Changer ensemble
            </button>
          </ae-bulk-action-bar>
          <ae-data-table
            selectable
            label="Élèves"
            [columns]="columns"
            [rows]="list"
            [rowName]="rowName"
            [(selected)]="selected"
          >
            <ng-template aeCell="name" let-row>
              @if (row.isRelative) {
                <strong>{{ listedName(row.pupil) }}</strong>
                <span class="ae-small ae-muted block">Pour un collègue</span>
              } @else {
                <button
                  type="button"
                  class="ae-link ae-strong"
                  (click)="changed.set([row])"
                >
                  {{ listedName(row.pupil) }}
                </button>
              }
            </ng-template>
            <ng-template aeCell="regime" let-row>{{
              regimeText(row)
            }}</ng-template>
            <ng-template aeCell="permission" let-row>{{
              permissionText(row)
            }}</ng-template>
            Aucun élève dans cette classe.
          </ae-data-table>
        } @else {
          <ul aeLines aria-label="Élèves">
            @for (row of list; track row.id) {
              <li aeLine>
                <div aeLineText>
                  <p class="ae-body ae-strong">{{ listedName(row.pupil) }}</p>
                  <p class="ae-small ae-muted">{{ regimeText(row) }}</p>
                  <p class="ae-small ae-muted">{{ permissionText(row) }}</p>
                </div>
                @if (row.isRelative) {
                  <span class="ae-small ae-muted">Pour un collègue</span>
                } @else {
                  <button aeButton (click)="changed.set([row])">
                    Modifier<span class="ae-sr"> {{ nameOf(row.pupil) }}</span>
                  </button>
                }
              </li>
            } @empty {
              <li class="ae-ui ae-muted">Aucun élève dans cette classe.</li>
            }
          </ul>
        }
      } @else if (classe() && !problem()) {
        <ae-skeleton-rows [rows]="6" />
      }
      @if (changed(); as list) {
        <gadia-leave-drawer
          [pupils]="pupilsOf(list)"
          [rule]="list.length === 1 ? list[0] : undefined"
          (done)="finish($event)"
          (closed)="changed.set(null)"
        />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LeaveRules {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly toaster = inject(AeToaster);
  protected readonly isWide = isWideScreen();
  protected readonly columns = COLUMNS;
  protected readonly listedName = listedName;
  protected readonly nameOf = nameOf;
  protected readonly regimeText = regimeText;
  protected readonly permissionText = permissionText;
  protected readonly path = [
    { label: 'Absences et retards', link: '/absences' },
    { label: 'Régimes et sorties' },
  ];

  readonly classe = input<string>();

  private readonly groups = signal<Response<'groups.index'>>([]);
  protected readonly classes = computed(() =>
    this.groups().filter(({ kind }) => kind === 'class'),
  );
  protected readonly rows = signal<Row[] | null>(null);
  protected readonly selected = signal<string[]>([]);
  protected readonly chosen = computed(() => {
    const selected = new Set(this.selected());
    return (this.rows() ?? []).filter(
      ({ id, isRelative }) => selected.has(id) && !isRelative,
    );
  });
  protected readonly changed = signal<Row[] | null>(null);
  protected readonly problem = signal('');
  protected readonly rowName = ({ pupil }: Row) => listedName(pupil);
  private pending = Subscription.EMPTY;

  constructor() {
    this.loadClasses();
    effect((onCleanup) => {
      this.classe();
      untracked(() => {
        this.rows.set(null);
        this.selected.set([]);
        this.readPupils();
      });
      onCleanup(() => this.pending.unsubscribe());
    });
  }

  protected load() {
    this.problem.set('');
    if (!this.groups().length) this.loadClasses();
    this.readPupils();
  }

  private loadClasses() {
    this.api.call('groups.index').subscribe({
      next: (groups) => this.groups.set(groups),
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  private readPupils() {
    const id = this.classe();
    if (!id) return;
    this.pending.unsubscribe();
    this.pending = this.api.call('study.rules', { params: { id } }).subscribe({
      next: ({ pupils }) => {
        this.problem.set('');
        this.rows.set(pupils.map((one) => ({ ...one, id: one.pupil.id })));
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected choose(id: string) {
    void this.router.navigate([], { queryParams: { classe: id || null } });
  }

  protected pupilsOf(rows: Row[]) {
    return rows.map(({ pupil }) => pupil);
  }

  protected finish(text: string) {
    this.changed.set(null);
    this.selected.set([]);
    this.toaster.show(text, { tone: 'success' });
    this.readPupils();
  }
}
