import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeLine,
  AeLines,
  AeLineText,
} from '@gadia/aether-ui';
import { AeAttendanceChip, AttendanceKind } from '@gadia/aether-ui/attendance';

import { knownOf, Noted, RollCall } from '@core/roll-call-content';
import { Session } from '@core/session';
import { nameOf } from '@shared/person-name';
import { counted } from '@shared/texts';

import { momentOf, writeMinute } from '../timetable/schedule';
import { countPupils, describeExit, Draft } from './roll-call-list';

interface Line {
  id: string;
  name: string;
  kind?: AttendanceKind;
  duration?: string;
  detail?: string;
}

const NOTHING: Draft = new Map();

const hourOf = (moment: string) =>
  writeMinute(momentOf(new Date(moment)).minute);

const KINDS: Record<Noted['state'], AttendanceKind> = {
  present: 'left',
  absent: 'absence',
  late: 'late',
  exempted: 'exempt',
};

/**
 * What the school life has received, with everybody who was not simply present.
 */
@Component({
  selector: 'gadia-roll-call-report',
  imports: [
    AeActions,
    AeAttendanceChip,
    AeBanner,
    AeButton,
    AeLine,
    AeLines,
    AeLineText,
  ],
  template: `
    @if (isWaiting()) {
      <ae-banner tone="info" heading="Appel enregistré sur cet appareil">
        Il partira tout seul au retour du réseau. Rouvrez Gadia si vous le
        fermez entre-temps.
        @if (isCorrection()) {
          Votre correction doit partir aujourd’hui : demain, seule la vie
          scolaire pourra changer cet appel.
        }
        <button aeActions aeButton size="sm" (click)="asked.emit()">
          Envoyer maintenant
        </button>
      </ae-banner>
    } @else {
      <ae-banner
        [tone]="isMine() ? 'success' : 'info'"
        [heading]="isMine() ? 'Appel terminé' : 'Appel déjà fait'"
      >
        {{ sentence() }}
      </ae-banner>
    }
    <section class="flex flex-col gap-3" aria-labelledby="counted">
      <h2 id="counted" class="ae-subheading ae-num">{{ title() }}</h2>
      @if (others().length) {
        <ul aeLines layout="roomy">
          @for (one of others(); track one.id) {
            <li aeLine>
              <div aeLineText>
                <p class="ae-body ae-strong">{{ one.name }}</p>
                @if (one.detail) {
                  <p class="ae-small ae-muted">{{ one.detail }}</p>
                }
              </div>
              @if (one.kind) {
                <ae-attendance-chip
                  [kind]="one.kind"
                  [duration]="one.duration"
                />
              }
            </li>
          }
        </ul>
      }
    </section>
    @if (canWrite()) {
      <div class="flex flex-wrap items-center gap-3">
        <button aeButton (click)="corrected.emit()">Corriger l’appel</button>
        @if (isToday()) {
          <p class="ae-small ae-muted">Vous pouvez corriger jusqu’à ce soir.</p>
        }
      </div>
    }
  `,
  host: { class: 'flex flex-col gap-4' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RollCallReport {
  private readonly session = inject(Session);

  readonly content = input.required<RollCall>();
  readonly isWaiting = input(false);

  /** The server already has the roll call: only its correction waits */
  readonly isCorrection = input(false);
  readonly corrected = output<void>();

  /** Try to send the list again */
  readonly asked = output<void>();

  protected readonly canWrite = computed(() => this.content().canWrite);
  protected readonly isToday = computed(
    () => this.content().lesson.date === momentOf(new Date()).day,
  );
  private readonly finisher = computed(
    () => this.content().rollCall?.finishedBy ?? null,
  );

  /** The session does not give the identifier of the person: two homonyms read "Par …" */
  protected readonly isMine = computed(() => {
    const [account, finisher] = [this.session.account(), this.finisher()];
    return !!account && !!finisher && nameOf(account) === nameOf(finisher);
  });
  protected readonly sentence = computed(() => {
    const [call, finisher] = [this.content().rollCall, this.finisher()];
    const hour = hourOf(call?.finishedAt ?? call?.updatedAt ?? '');
    return this.isMine() || !finisher
      ? `La vie scolaire l’a reçu à ${hour}.`
      : `Par ${nameOf(finisher)}, à ${hour}.`;
  });
  protected readonly title = computed(() => {
    const { present, late } = countPupils(this.content(), NOTHING);
    const text = counted(present, 'présent');
    return late ? `${text}, dont ${late} en retard` : text;
  });
  protected readonly others = computed(() =>
    this.content().pupils.flatMap((pupil): Line[] => {
      const base = { id: pupil.id, name: nameOf(pupil) };
      if (!pupil.attendance)
        return [{ ...base, detail: 'Pas encore dans l’appel' }];
      const { state, lateMinutes, exit } = knownOf(pupil);
      if (state === 'present' && !exit) return [];
      const duration = lateMinutes ? `${lateMinutes} min` : undefined;
      const detail = exit ? describeExit(exit) : undefined;
      return [{ ...base, kind: KINDS[state], duration, detail }];
    }),
  );
}
