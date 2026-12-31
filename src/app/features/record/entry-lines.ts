import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  AeBadge,
  AeBanner,
  AeIconButton,
  AeLine,
  AeLines,
  AeLineText,
  AeMenu,
  AeMenuItem,
  AePanelTrigger,
  AeToaster,
} from '@gadia/aether-ui';

import { Abilities } from '@core/abilities';
import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';
import { formatDay } from '@shared/dates';
import { listedName, nameOf } from '@shared/person-name';

import { classOf } from '../absences/absence-texts';
import { EntryDrawer } from './entry-drawer';
import {
  Entry,
  ENTRY_NAMES,
  ENTRY_TONES,
  shownText,
  signedText,
} from './record-texts';
import { RemoveDialog } from './remove-dialog';

/**
 * Words written to the families, with who has read them
 */
@Component({
  selector: 'gadia-entry-lines',
  imports: [
    AeBadge,
    AeBanner,
    AeIconButton,
    AeLine,
    AeLines,
    AeLineText,
    AeMenu,
    AeMenuItem,
    AePanelTrigger,
    EntryDrawer,
    RemoveDialog,
  ],
  template: `
    @if (!removed() && change.problem(); as text) {
      <ae-banner tone="danger">{{ text }}</ae-banner>
    }
    <ul aeLines layout="roomy" [attr.aria-label]="label()">
      @for (one of entries(); track one.id) {
        <li aeLine>
          <div aeLineText>
            @if (!samePupil()) {
              <p class="ae-body ae-strong">
                {{ listedName(one.pupil) }}
                <span class="ae-ui ae-muted">{{ classOf(one.pupil) }}</span>
              </p>
            }
            <p class="ae-body whitespace-pre-line break-words">
              {{ one.text }}
            </p>
            <p class="ae-small ae-muted">
              {{ nameOf(one.author) }}, le {{ formatDay(one.writtenOn) }}.
              {{ shownText(one) }}.
            </p>
            <span class="flex flex-wrap gap-2">
              <ae-badge [tone]="tones[one.kind]">{{
                names[one.kind]
              }}</ae-badge>
              @if (one.needsSignature && one.isShown) {
                <ae-badge
                  [tone]="one.signatures.length ? 'success' : 'neutral'"
                  >{{ signedText(one) }}</ae-badge
                >
              }
            </span>
          </div>
          @if (canChange(one)) {
            <button
              aeIconButton
              outlined
              icon="dots-three"
              [label]="'Actions pour le mot à ' + nameOf(one.pupil)"
              [aePanelTrigger]="more"
            ></button>
            <ae-menu #more [label]="'Actions pour ' + nameOf(one.pupil)">
              <button aeMenuItem (click)="more.close(); edited.set(one)">
                Modifier
              </button>
              @if (canHandle && !one.isShown) {
                <button aeMenuItem (click)="more.close(); publish(one, 'now')">
                  Montrer à la famille maintenant
                </button>
                @if (one.shownFrom) {
                  <button
                    aeMenuItem
                    (click)="more.close(); publish(one, 'held')"
                  >
                    Garder pour plus tard
                  </button>
                }
              }
              <button
                aeMenuItem
                danger
                (click)="more.close(); removed.set(one)"
              >
                Effacer
              </button>
            </ae-menu>
          }
        </li>
      }
    </ul>
    @if (edited(); as one) {
      <gadia-entry-drawer
        [entry]="one"
        (done)="finish($event)"
        (closed)="edited.set(null)"
      />
    }
    @if (removed(); as one) {
      <gadia-remove-dialog
        heading="Effacer ce mot"
        verb="Effacer"
        [problem]="change.problem()"
        [sending]="change.sending()"
        (confirmed)="remove(one)"
        (closed)="removed.set(null)"
      >
        Il disparaît aussi pour la famille, avec ses signatures.
      </gadia-remove-dialog>
    }
  `,
  host: { class: 'flex flex-col gap-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EntryLines {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  protected readonly canHandle = inject(Abilities).can('record.handle');
  protected readonly change = injectChange();
  protected readonly names = ENTRY_NAMES;
  protected readonly tones = ENTRY_TONES;
  protected readonly nameOf = nameOf;
  protected readonly listedName = listedName;
  protected readonly classOf = classOf;
  protected readonly formatDay = formatDay;
  protected readonly shownText = shownText;
  protected readonly signedText = signedText;

  readonly label = input.required<string>();
  readonly entries = input.required<Entry[]>();
  readonly samePupil = input(false, { transform: booleanAttribute });
  readonly readonly = input(false, { transform: booleanAttribute });
  readonly changed = output<void>();

  protected readonly edited = signal<Entry | null>(null);
  protected readonly removed = signal<Entry | null>(null);

  /** The author corrects a word as long as no family has read it */
  protected canChange({ isShown }: Entry) {
    return !this.readonly() && (this.canHandle || !isShown);
  }

  protected publish({ id, version }: Entry, publication: 'now' | 'held') {
    const sent = { params: { id }, body: { version, publication } };
    this.change.send(this.api.call('notebook.publish', sent), () =>
      this.finish(
        publication === 'now'
          ? 'La famille peut le lire.'
          : 'Gardé : la famille ne le voit pas.',
      ),
    );
  }

  protected remove({ id, version }: Entry) {
    const sent = { params: { id }, body: { version } };
    this.change.send(this.api.call('notebook.remove', sent), () =>
      this.finish('Mot effacé.'),
    );
  }

  protected finish(text: string) {
    this.edited.set(null);
    this.removed.set(null);
    this.toaster.show(text, { tone: 'success' });
    this.changed.emit();
  }
}
