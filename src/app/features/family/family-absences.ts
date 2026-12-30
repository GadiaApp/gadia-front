import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Params, Router } from '@angular/router';
import {
  AeActions,
  AeAvatar,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeFooter,
  AeLine,
  AeLines,
  AeLineText,
  AeLink,
  AeModal,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import {
  AeAbsenceFileChip,
  AeAttendanceChip,
  AeRequestCard,
} from '@gadia/aether-ui/attendance';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { permissionText, regimeText } from '@shared/leave-texts';
import { PageLayout } from '@shared/page-layout';
import { nameOf } from '@shared/person-name';

import { fullDay, writeMinute } from '../timetable/schedule';
import { AnnounceForm } from './announce-form';
import {
  Child,
  chipOf,
  detailOf,
  FamilyAbsence,
  FamilyBoard,
  hoursOf,
  isWaiting,
  lateText,
  missedText,
  Period,
  Statement,
  statementFor,
  stillAnnounced,
  writePeriod,
} from './family-texts';
import { JustifyForm } from './justify-form';

const isInside = (one: Period, other: Period) =>
  one.startsOn >= other.startsOn && one.endsOn <= other.endsOn;

/** First what waits for an answer, then everything else of the year */
function arrange(child: Child) {
  const request = child.canJustify
    ? (child.absences.find(isWaiting) ?? null)
    : null;
  const rowOf = (absence: FamilyAbsence) => {
    const own = statementFor(child, absence);
    const isOpen = absence.state === 'justified';
    return {
      absence,
      own,
      detail: detailOf(child, absence, own !== undefined),
      canAddDocument: isOpen && own !== undefined && !own.hasFile,
    };
  };
  return {
    child,
    request,
    announced: stillAnnounced(child).map((period) => ({
      period,
      own: child.statements.find((one) => isInside(one, period)),
    })),
    absences: child.absences.filter((one) => one !== request).map(rowOf),
    lates: child.lates,
  };
}

/**
 * Absences and late arrivals of the children of a person, or of the pupil who is signed in. Those
 * who have a full access answer the school from here. The form that is open is in the address, so
 * that the back button of a phone closes it.
 */
@Component({
  selector: 'gadia-family-absences',
  imports: [
    AeAbsenceFileChip,
    AeActions,
    AeAttendanceChip,
    AeAvatar,
    AeBanner,
    AeButton,
    AeEmptyState,
    AeFooter,
    AeLine,
    AeLines,
    AeLineText,
    AeLink,
    AeModal,
    AeRequestCard,
    AeSkeletonRows,
    AnnounceForm,
    JustifyForm,
    PageLayout,
  ],
  templateUrl: './family-absences.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FamilyAbsences {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly toaster = inject(AeToaster);
  private readonly abilities = inject(Abilities);
  private readonly whileShown = takeUntilDestroyed<FamilyBoard>();
  protected readonly change = injectChange();
  protected readonly nameOf = nameOf;
  protected readonly regimeText = regimeText;
  protected readonly permissionText = permissionText;
  protected readonly fullDay = fullDay;
  protected readonly writeMinute = writeMinute;
  protected readonly hoursOf = hoursOf;
  protected readonly writePeriod = writePeriod;
  protected readonly missedText = missedText;
  protected readonly lateText = lateText;
  protected readonly chipOf = chipOf;
  protected readonly isWaiting = isWaiting;

  /** Absence being explained */
  readonly justifier = input<string>();

  /** Message that only misses its document */
  readonly document = input<string>();
  readonly annoncer = input<string>();

  protected readonly board = signal<FamilyBoard | null>(null);
  protected readonly problem = signal('');
  protected readonly withdrawn = signal<Statement | null>(null);

  protected readonly families = computed(() =>
    (this.board()?.children ?? []).map(arrange),
  );
  protected readonly writable = computed(() =>
    (this.board()?.children ?? []).filter(({ canJustify }) => canJustify),
  );
  protected readonly isPupil = computed(() => !this.abilities.hasChildren());
  protected readonly isOnlyFollowing = computed(
    () =>
      !this.isPupil() &&
      this.families().length > 0 &&
      this.writable().length === 0,
  );
  protected readonly isAnnouncing = computed(
    () => this.annoncer() !== undefined && this.writable().length > 0,
  );

  /** An address from yesterday opens nothing when the absence is already explained */
  protected readonly justified = computed(() => {
    const id = this.justifier();
    for (const child of this.writable()) {
      const absence = child.absences.find((one) => one.id === id);
      if (!absence) continue;
      const statement = child.statements.find(
        (one) => one.id === this.document() && !one.hasFile,
      );
      if (statement || isWaiting(absence)) return { child, absence, statement };
    }
    return null;
  });

  constructor() {
    this.load();
  }

  protected load() {
    this.problem.set('');
    this.api
      .call('family_attendance.index')
      .pipe(this.whileShown)
      .subscribe({
        next: (board) => this.board.set(board),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected goTo(queryParams: Params) {
    void this.router.navigate(['/mes-absences'], { queryParams });
  }

  protected saidIn({ reason, text }: Statement) {
    return [reason, text].filter(Boolean).join('. ');
  }

  protected finish(text: string) {
    this.toaster.show(text, { tone: 'success' });
    this.goTo({});
    this.load();
  }

  protected withdraw({ id }: Statement) {
    this.change.send(
      this.api.call('family_attendance.withdraw', { params: { id } }),
      () => {
        this.withdrawn.set(null);
        this.toaster.show('Annonce retirée.', { tone: 'success' });
        this.load();
      },
    );
  }
}
