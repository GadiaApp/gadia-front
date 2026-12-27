import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  AeBanner,
  AeButton,
  AeFooter,
  AeModal,
  AeSkeletonRows,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { counted } from '@shared/texts';

import { DraftBook, writePlace } from './draft-texts';

type Repair = Response<'repairs.draft'>;
export type RepairMove = Repair['proposals'][number]['moves'][number];

/** A good repair can move many lessons: the other proposals must stay in sight */
const FIRST_MOVES = 8;

/**
 * Asks the solver how to settle the conflicts of a draft and to place what is left, with few moves.
 * The person chooses a proposal, or none.
 */
@Component({
  selector: 'gadia-repair-drawer',
  imports: [AeBanner, AeButton, AeFooter, AeModal, AeSkeletonRows, RouterLink],
  template: `
    <ae-modal
      width="520px"
      placement="side"
      heading="Proposer une réparation"
      description="Gadia cherche comment régler les conflits et placer les séances qui restent, en bougeant peu de séances. Les séances verrouillées ne bougent pas."
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <div class="flex flex-col gap-4">
        @if (problem()) {
          <ae-banner tone="danger">{{ problem() }}</ae-banner>
        } @else if (found(); as known) {
          @if (known.missing.length) {
            <ae-banner tone="warning" heading="Il manque quelque chose">
              Le contrôle du calcul automatique dit ce qu’il faut corriger
              d’abord.
            </ae-banner>
          } @else if (known.proposals.length) {
            <p class="ae-ui" role="status">
              {{ countText() }} Rien ne change avant votre choix.
            </p>
            <ul class="flex flex-col gap-3">
              @for (proposal of proposals(); track $index) {
                <li class="ae-card flex flex-col gap-3 p-4">
                  <div>
                    <h3 class="ae-ui ae-strong">{{ proposal.title }}</h3>
                    <p class="ae-small ae-muted">{{ proposal.issues }}</p>
                  </div>
                  <ul class="flex flex-col gap-2">
                    @for (line of proposal.shown; track line.id) {
                      <li class="flex flex-col">
                        <span class="ae-ui">{{ line.name }}</span>
                        <span class="ae-small ae-muted">{{ line.change }}</span>
                      </li>
                    }
                  </ul>
                  @if (proposal.hiddenCount) {
                    <button
                      aeButton
                      size="sm"
                      variant="quiet"
                      class="self-start"
                      (click)="wholeIndex.set($index)"
                    >
                      Voir les {{ proposal.hiddenCount }} autres séances
                    </button>
                  }
                  <button
                    aeButton
                    variant="primary"
                    class="self-start"
                    [loading]="sending()"
                    [attr.aria-label]="'Choisir cette ' + proposal.label"
                    (click)="chosen.emit(proposal.moves)"
                  >
                    Choisir cette proposition
                  </button>
                </li>
              }
            </ul>
          } @else {
            <div role="status" class="flex flex-col gap-1">
              <h3 class="ae-h3">Rien trouvé en quelques secondes</h3>
              <p class="ae-ui ae-muted">
                Une solution existe peut-être. Un calcul complet cherche plus
                longtemps, et déplace plus de séances.
              </p>
            </div>
          }
        } @else {
          <p class="ae-ui ae-muted" role="status">Recherche en cours…</p>
          <ae-skeleton-rows />
        }
      </div>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Régler à la main</button>
        @if (needsCalculation()) {
          <a
            aeButton
            variant="primary"
            routerLink="/emploi-du-temps/construire/calcul"
            [queryParams]="{ version: draftId() }"
            queryParamsHandling="merge"
            >Aller au calcul</a
          >
        } @else if (problem()) {
          <button aeButton variant="primary" (click)="search()">
            Réessayer
          </button>
        }
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RepairDrawer implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown = takeUntilDestroyed<Repair>();

  readonly draftId = input.required<string>();
  readonly book = input.required<DraftBook>();
  readonly sending = input(false);
  readonly chosen = output<RepairMove[]>();
  readonly closed = output<void>();

  /** Null until the answer, which takes a few seconds */
  protected readonly found = signal<Repair | null>(null);
  protected readonly problem = signal('');

  /** The proposal whose moves are all shown */
  protected readonly wholeIndex = signal(-1);
  protected readonly needsCalculation = computed(
    () => this.found()?.proposals.length === 0,
  );
  protected readonly countText = computed(
    () => `${counted(this.found()!.proposals.length, 'proposition')}.`,
  );
  protected readonly proposals = computed(() =>
    (this.found()?.proposals ?? []).map(({ moves, issues }, index) => {
      const lines = moves.map((move) => this.describeMove(move));
      const isWhole =
        this.wholeIndex() === index || lines.length <= FIRST_MOVES + 1;
      const shown = isWhole ? lines : lines.slice(0, FIRST_MOVES);
      return {
        moves,
        shown,
        hiddenCount: lines.length - shown.length,
        label: `proposition (${index + 1})`,
        title: `Proposition ${index + 1} : ${counted(moves.length, 'séance change', 'séances changent')}`,
        issues: this.describeIssues(issues),
      };
    }),
  );

  ngOnInit() {
    this.search();
  }

  protected search() {
    this.problem.set('');
    this.found.set(null);
    this.api
      .call('repairs.draft', {
        params: { id: this.draftId() },
        body: { scope: 'wholeSchool' },
      })
      .pipe(this.whileShown)
      .subscribe({
        next: (found) => this.found.set(found),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  private describeIssues({
    conflict,
    required,
  }: Repair['proposals'][number]['issues']) {
    const conflicts = conflict ? counted(conflict, 'conflit') : 'Aucun conflit';
    return required
      ? `Ensuite : ${conflicts.toLowerCase()}, ${counted(required, 'règle non respectée', 'règles non respectées')}.`
      : `Ensuite : ${conflicts.toLowerCase()}, toutes les règles respectées.`;
  }

  private describeMove({ id, place, roomIds }: RepairMove) {
    const book = this.book();
    const lesson = book.lessons.get(id);
    const write = (
      when: { weekday: number; startMinute: number },
      rooms: string[],
    ) =>
      [writePlace(when), rooms.map(book.roomName).join(', ')]
        .filter(Boolean)
        .join(', ');
    const { weekday = null, startMinute = null } = lesson ?? {};
    const before =
      weekday === null || startMinute === null
        ? 'Pas encore placée'
        : write({ weekday, startMinute }, lesson!.roomIds);
    return {
      id,
      name: lesson ? book.nameOf(lesson) : 'Une séance ajoutée depuis',
      change: `${before} → ${write(place, roomIds)}`,
    };
  }
}
