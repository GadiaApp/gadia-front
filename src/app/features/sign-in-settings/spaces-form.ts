import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  AeBadge,
  AeBanner,
  AeButton,
  AeCheckbox,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
  AePageSection,
  AeToaster,
} from '@gadia/aether-ui';
import { switchMap } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { Proof } from '@core/proof';
import { SPACE_NAMES } from '@shared/roles';
import { counted } from '@shared/texts';

import { SettingsStore } from './settings-store';
import {
  Choice,
  choiceOf,
  countPeople,
  describeChoice,
  isClosed,
  isSame,
  Space,
} from './spaces';

type Effect = Response<'sign_in_settings.preview'>[number];

/**
 * Which ways open each space. What was chosen and not saved stays when something else changes in the
 * meantime, unless its provider was switched off: the space could close by itself. The effects are
 * shown before anything is saved.
 */
@Component({
  selector: 'gadia-spaces-form',
  imports: [
    AeBadge,
    AeBanner,
    AeButton,
    AeCheckbox,
    AeField,
    AeFooter,
    AeInput,
    AeModal,
    AePageSection,
  ],
  template: `
    <ae-page-section
      heading="Les espaces"
      detail="Cochez une ou plusieurs façons d’entrer. Rien de coché : l’espace est fermé."
    >
      @if (problem()) {
        <ae-banner tone="danger">{{ problem() }}</ae-banner>
      }
      <ul class="flex flex-col">
        @for (row of rows(); track row.role) {
          <li class="border-t border-border py-4 first:border-t-0 first:pt-0">
            <div
              class="flex flex-col gap-3"
              role="group"
              [attr.aria-label]="'Espace ' + row.name"
            >
              <div class="flex flex-wrap items-center gap-x-6 gap-y-3">
                <div class="flex min-w-0 flex-1 basis-[12rem] flex-col">
                  <strong>{{ row.name }}</strong>
                  <span class="ae-small ae-muted">{{ row.count }}</span>
                </div>
                <div class="flex flex-[2_1_18rem] flex-wrap gap-x-6 gap-y-3">
                  @if (row.role === 'admin') {
                    <span class="ae-ui">Compte Gadia : toujours ouvert</span>
                  } @else {
                    <ae-checkbox
                      label="Compte Gadia"
                      [value]="row.choice.isGadiaAllowed"
                      (valueChange)="allowGadia(row.choice, $event)"
                    />
                  }
                  @for (provider of active(); track provider.id) {
                    <ae-checkbox
                      [label]="provider.name"
                      [value]="row.choice.providerIds.includes(provider.id)"
                      (valueChange)="allow(row.choice, provider.id, $event)"
                    />
                  }
                </div>
                <p class="flex flex-1 basis-[12rem] flex-wrap gap-2">
                  <ae-badge
                    [icon]="row.isClosed ? 'lock-simple' : undefined"
                    [tone]="row.isClosed ? 'danger' : 'neutral'"
                    >{{ row.state }}</ae-badge
                  >
                  @if (row.isChanged) {
                    <ae-badge tone="warning">Pas encore enregistré</ae-badge>
                  }
                </p>
              </div>
              @if (row.isClosed) {
                <ae-field label="Message pour ces personnes, facultatif">
                  <input
                    #message
                    aeInput
                    maxlength="500"
                    [value]="row.choice.message ?? ''"
                    (input)="change({ ...row.choice, message: message.value })"
                  />
                </ae-field>
              }
            </div>
          </li>
        }
      </ul>
      <ae-banner heading="L’administrateur garde toujours son compte Gadia">
        Si l’ENT tombe en panne ou si un réglage est faux, il faut que quelqu’un
        puisse encore entrer pour réparer.
      </ae-banner>
      @if (changed().length) {
        <div class="flex flex-wrap items-center gap-3">
          <strong role="status">{{
            counted(changed().length, 'espace change', 'espaces changent')
          }}</strong>
          <button aeButton variant="quiet" (click)="forget()">Annuler</button>
          <button
            aeButton
            variant="primary"
            [loading]="sending()"
            (click)="preview()"
          >
            Vérifier et enregistrer
          </button>
        </div>
      }
    </ae-page-section>
    <ae-modal
      heading="Enregistrer ces changements ?"
      [open]="effects() !== null"
      (openChange)="$event || effects.set(null)"
    >
      <ul class="flex flex-col gap-2">
        @for (row of changed(); track row.role) {
          <li>
            <strong>{{ row.name }}</strong> : {{ row.former }} devient
            <strong>{{ row.state }}</strong>
          </li>
        }
      </ul>
      @for (warning of warnings(); track warning) {
        <ae-banner tone="warning">{{ warning }}</ae-banner>
      }
      <p>Les autres administrateurs et la direction seront prévenus.</p>
      <ng-container aeFooter>
        <button aeButton (click)="effects.set(null)">Revenir</button>
        <button aeButton variant="primary" (click)="save()">Enregistrer</button>
      </ng-container>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpacesForm {
  private readonly api = inject(ApiClient);
  private readonly proof = inject(Proof);
  private readonly toaster = inject(AeToaster);

  private readonly store = inject(SettingsStore);

  private readonly edits = signal<ReadonlyMap<Choice['role'], Choice>>(
    new Map(),
  );
  protected readonly active = computed(() =>
    (this.store.settings()?.providers ?? []).filter(({ isActive }) => isActive),
  );
  protected readonly rows = computed(() => {
    const active = this.active();
    const isActive = (id: string) => active.some((one) => one.id === id);
    return (this.store.settings()?.spaces ?? []).map((space) => {
      const edit = this.edits().get(space.role);
      const isLost = !edit?.providerIds.every(isActive);
      const choice: Choice = edit && !isLost ? edit : space;
      return {
        role: space.role,
        name: SPACE_NAMES[space.role],
        count: this.describeCount(space),
        choice,
        isClosed: isClosed(choice),
        isChanged: !isSame(choice, space),
        state: describeChoice(choice, active),
        former: describeChoice(space, active),
      };
    });
  });
  protected readonly changed = computed(() =>
    this.rows().filter(({ isChanged }) => isChanged),
  );
  readonly isChanged = computed(() => this.changed().length > 0);

  /** Null until the person asks to save */
  protected readonly effects = signal<Effect[] | null>(null);
  protected readonly warnings = computed(() =>
    this.changed().flatMap((row) => {
      const effect = this.effects()?.find(({ role }) => role === row.role);
      if (!effect) return [];
      const { losing, unlinked } = effect;
      if (row.isClosed)
        return [
          `L’espace ${row.name} se ferme. ${countPeople(row.role, losing)} ne ${losing > 1 ? 'pourront' : 'pourra'} plus y entrer.`,
        ];
      return [
        ...(losing
          ? [
              `${countPeople(row.role, losing)} ${losing > 1 ? 'perdent' : 'perd'} leur façon d’entrer dans l’espace ${row.name}.`.replace(
                'perd leur',
                'perd sa',
              ),
            ]
          : []),
        ...(unlinked
          ? [
              `${countPeople(row.role, unlinked)} n’${unlinked > 1 ? 'ont' : 'a'} pas encore relié ${unlinked > 1 ? 'leur' : 'son'} compte : il faudra un code imprimé.`,
            ]
          : []),
      ];
    }),
  );
  protected readonly sending = signal(false);
  protected readonly problem = signal('');
  protected readonly counted = counted;

  protected allowGadia(choice: Choice, isGadiaAllowed: boolean) {
    this.change({ ...choice, isGadiaAllowed });
  }

  protected allow(choice: Choice, id: string, isAllowed: boolean) {
    const others = choice.providerIds.filter((one) => one !== id);
    this.change({
      ...choice,
      providerIds: isAllowed ? [...others, id] : others,
    });
  }

  protected change(choice: Choice) {
    this.edits.update((edits) => new Map(edits).set(choice.role, choice));
  }

  protected forget() {
    this.edits.set(new Map());
    this.problem.set('');
  }

  protected preview() {
    if (this.sending()) return;
    this.sending.set(true);
    this.problem.set('');
    const preview = this.store.read().pipe(
      switchMap(() => {
        const body = { spaces: this.read() };
        return this.api.call('sign_in_settings.preview', { body });
      }),
    );
    this.proof.before(preview).subscribe({
      next: (effects) => {
        if (this.changed().length) this.effects.set(effects);
      },
      error: (failure: ApiFailure) => this.fail(failure),
      complete: () => this.sending.set(false),
    });
  }

  protected save() {
    this.effects.set(null);
    this.sending.set(true);
    const body = { spaces: this.read() };
    this.proof
      .before(this.api.call('sign_in_settings.choose', { body }))
      .subscribe({
        next: () => {
          this.toaster.show('Réglage enregistré.', { tone: 'success' });
          this.store.read().subscribe({
            next: () => this.edits.set(new Map()),
            error: (failure: ApiFailure) => this.fail(failure),
          });
        },
        error: (failure: ApiFailure) => this.fail(failure),
        complete: () => this.sending.set(false),
      });
  }

  private read() {
    return this.rows().map(({ choice }) => choiceOf(choice));
  }

  private describeCount({ role, people, linked, providerIds }: Space) {
    const count = countPeople(role, people);
    if (!providerIds.length || !people) return count;
    return `${count}, ${linked.toLocaleString('fr-FR')} ${linked > 1 ? 'ont' : 'a'} relié ${linked > 1 ? 'leur' : 'son'} compte`;
  }

  private fail(failure: ApiFailure) {
    this.sending.set(false);
    this.problem.set(describeFailure(failure));
    if (failure.code === 'E_PROVIDER_UNKNOWN')
      this.store.read().subscribe({ error: () => {} });
  }
}
