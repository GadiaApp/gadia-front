import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeAnswerGrid,
  AeBanner,
  AeButton,
  AeCard,
  AeEmptyState,
  AePictureRegion,
  AeProgress,
  AeShortcutBar,
  AeShortcutZone,
  AeSkeletonRows,
  AeToaster,
  PictureArea,
  PictureMark,
} from '@gadia/aether-ui';
import { Subscription } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { BrowserPage } from '@core/browser-page';
import { injectChange } from '@shared/change';
import { nameOf } from '@shared/person-name';
import { counted } from '@shared/texts';

import { FormFrame } from './form-frame';
import { FormStore } from './form-store';
import {
  describeCount,
  describeFormFailure,
  explainReview,
  isWholeAnswer,
  OpenSheet,
  SheetPage,
} from './form-texts';

type Zone = OpenSheet['zones'][number];

/** Around what is enlarged, in parts of the page: a box alone tells nothing */
const MARGIN = { x: 0.02, y: 0.012 };
const BOX_WIDTH = 0.42;

const SHORTCUTS = [
  { keys: ['1', '0'], range: true, label: 'Cocher ou vider' },
  { keys: ['Entrée'], label: 'Valider, suivante' },
  { keys: ['Retour arrière'], label: 'Précédente' },
  { keys: ['N'], label: 'Je ne peux pas décider' },
];

/** A zone with its surroundings, never out of the page */
function enlarge(zone: Zone, width = zone.width): PictureArea {
  const x = Math.max(0, zone.x - MARGIN.x);
  const y = Math.max(0, zone.y - MARGIN.y);
  return {
    x,
    y,
    width: Math.min(1 - x, width + 2 * MARGIN.x),
    height: Math.min(1 - y, zone.height + 2 * MARGIN.y),
  };
}

const namesIn = (page: SheetPage, state: 'chosen' | 'doubtful') =>
  (page.boxes ?? [])
    .filter((box) => box.state === state)
    .map(({ name }) => name);

/**
 * One sheet after another, a person settles what the machine could not: the picture on one side, the
 * boxes on the other. Everything can be done from the keyboard.
 */
@Component({
  selector: 'gadia-form-review',
  imports: [
    AeActions,
    AeAnswerGrid,
    AeBanner,
    AeButton,
    AeCard,
    AeEmptyState,
    AePictureRegion,
    AeProgress,
    AeShortcutBar,
    AeShortcutZone,
    AeSkeletonRows,
    FormFrame,
    RouterLink,
  ],
  providers: [FormStore],
  templateUrl: './form-review.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormReview {
  private readonly api = inject(ApiClient);
  private readonly page = inject(BrowserPage);
  private readonly toaster = inject(AeToaster);
  protected readonly store = inject(FormStore);
  protected readonly change = injectChange();
  protected readonly counted = counted;
  protected readonly nameOf = nameOf;
  protected readonly explainReview = explainReview;
  protected readonly shortcuts = SHORTCUTS;

  readonly id = input.required<string>();

  /** The sheet to start with */
  readonly feuille = input<string>();

  private readonly zone = viewChild(AeShortcutZone);
  private readonly grid = viewChild<AeAnswerGrid<string>>(AeAnswerGrid);

  /** Written once: a settled sheet stays in it, to come back to it */
  protected readonly queue = signal<string[] | null>(null);
  protected readonly position = signal(0);
  private readonly skippedIds = signal<string[]>([]);
  protected readonly hasKeys = signal(true);

  /** Until the pages are read again, these still look as if they were waiting */
  private readonly settledIds = linkedSignal<unknown, string[]>({
    source: this.store.form,
    computation: () => [],
  });
  protected readonly left = computed(() =>
    this.store
      .toReview()
      .map(({ sheet }) => sheet.id)
      .filter((id) => !this.settledIds().includes(id)),
  );
  protected readonly skippedCount = computed(
    () => this.left().filter((id) => this.skippedIds().includes(id)).length,
  );
  protected readonly familyCount = computed(
    () => this.store.waiting().length - this.store.toReview().length,
  );

  private readonly sheetId = computed(() => this.queue()?.[this.position()]);
  protected readonly isOver = computed(() => !!this.queue() && !this.sheetId());
  protected readonly sheet = signal<OpenSheet | null>(null);
  protected readonly className = computed(
    () =>
      this.store.served().find(({ sheet }) => sheet.id === this.sheetId())
        ?.class?.name,
  );

  /**
   * What was typed before, or else what the page clearly says. Between several answers, nothing is
   * chosen for the person.
   */
  protected readonly subjectIds = linkedSignal<string[]>(() => {
    const [sheet, main] = [this.sheet(), this.main()];
    if (sheet?.review?.includes('versions')) return [];
    return sheet?.answerIds ?? (main ? namesIn(main, 'chosen') : []);
  });
  protected readonly main = computed(() => {
    const sheet = this.sheet();
    if (!sheet) return null;
    return (
      sheet.pages.find(({ id }) => id === sheet.pageId) ??
      sheet.pages.at(0) ??
      null
    );
  });
  protected readonly versions = computed(() => {
    const sheet = this.sheet();
    return sheet?.review?.includes('versions') ? sheet.pages : [];
  });

  /** An answer that was settled before another one came on paper */
  protected readonly formerIds = computed(() => {
    const sheet = this.sheet();
    return sheet?.review?.includes('versions') ? sheet.answerIds : null;
  });

  protected readonly answers = computed(
    () =>
      this.sheet()?.options.map(({ id, label }) => ({ value: id, label })) ??
      [],
  );
  protected readonly doubtful = computed(() => {
    const main = this.main();
    return main && this.versions().length < 2 ? namesIn(main, 'doubtful') : [];
  });
  protected readonly closeUp = computed(() => {
    const zone = this.zoneOf(this.doubtful().at(0));
    if (!zone || !this.main()?.isStraight) return null;
    return { area: enlarge(zone, BOX_WIDTH), name: this.labelOf(zone.name) };
  });
  protected readonly lacksSignature = computed(
    () => !!this.sheet()?.review?.includes('signature'),
  );
  protected readonly signature = computed(() => {
    const zone = this.sheet()?.zones.find(({ kind }) => kind === 'signature');
    return zone && this.lacksSignature() && this.main()?.isStraight
      ? enlarge(zone)
      : null;
  });

  protected readonly isWhole = computed(() => {
    const [sheet, ids] = [this.sheet(), this.subjectIds()];
    return !ids.length || (!!sheet && isWholeAnswer(ids, sheet));
  });
  protected readonly summary = computed(() => {
    const [sheet, count] = [this.sheet(), this.subjectIds().length];
    if (!sheet) return '';
    if (!count) return `Aucune case. ${nameOf(sheet.pupil)} restera sans vœu.`;
    const ticked = counted(count, 'case cochée', 'cases cochées');
    return this.isWhole() ? `${ticked}.` : `${ticked}. ${describeCount(sheet)}`;
  });
  protected readonly saving = computed(() => {
    if (!this.subjectIds().length) return 'Laisser sans vœu';
    return this.lacksSignature()
      ? 'Accepter sans signature'
      : 'Valider et passer à la suivante';
  });

  private reading = Subscription.EMPTY;

  constructor() {
    effect(() => this.store.id.set(this.id()));
    effect(() => {
      this.feuille();
      untracked(() => {
        this.queue.set(null);
        if (this.store.form()) this.start();
      });
    });
    effect(() => {
      if (this.store.form() && !untracked(this.queue))
        untracked(() => this.start());
    });
    effect(() => {
      const id = this.sheetId();
      untracked(() => this.open(id));
    });
    inject(DestroyRef).onDestroy(() => this.reading.unsubscribe());
  }

  protected marksOf(page: SheetPage): PictureMark[] {
    if (!page.isStraight) return [];
    const others = this.versions().filter(({ id }) => id !== page.id);
    const names = others.length
      ? namesIn(page, 'chosen').filter((name) =>
          others.some((other) => !namesIn(other, 'chosen').includes(name)),
        )
      : this.doubtful();
    const label = others.length ? 'Différente' : 'Douteuse';
    return names.flatMap((name) => {
      const zone = this.zoneOf(name);
      return zone ? [{ ...zone, label }] : [];
    });
  }

  protected describe(page: SheetPage) {
    return page.boxes
      ? this.nameAll(namesIn(page, 'chosen'))
      : 'Cases illisibles';
  }

  protected nameAll(ids: string[]) {
    return ids.map((id) => this.labelOf(id)).join(', ') || 'Aucune case';
  }

  protected missingOf({ hasPicture }: SheetPage) {
    return hasPicture
      ? 'L’image ne s’affiche pas. Rechargez la page.'
      : 'L’image de cette page n’est plus gardée.';
  }

  protected tick(ids: string[]) {
    this.change.problem.set('');
    this.subjectIds.set(ids);
  }

  protected take(page: SheetPage) {
    this.choose(namesIn(page, 'chosen'));
  }

  protected choose(ids: string[]) {
    this.tick(ids);
    this.zone()?.focus();
  }

  /** What is left, with what was put aside */
  protected resume() {
    const ids = this.left();
    this.skippedIds.set([]);
    this.position.set(0);
    this.queue.set(ids);
  }

  protected press(event: KeyboardEvent) {
    if (this.sheet() && this.grid()?.press(event))
      return event.preventDefault();
    const key = event.key.toLowerCase();
    if (key === 'enter' && this.sheet()) this.saveFromKey();
    else if (key === 'backspace') this.goBack();
    else if (key === 'n') this.skip();
    else return;
    event.preventDefault();
  }

  protected save() {
    const [sheet, subjectIds] = [this.sheet(), this.subjectIds()];
    if (!sheet || !this.isWhole()) return;
    const call = this.api.call('form_scans.decide', {
      params: { id: sheet.id },
      body: { version: sheet.version, subjectIds },
    });
    this.change.send(
      call,
      () => {
        this.skippedIds.update((ids) => ids.filter((id) => id !== sheet.id));
        this.settledIds.update((ids) => [...ids, sheet.id]);
        this.goTo(this.position() + 1);
      },
      (failure) => {
        if (failure.code === 'E_CHANGED_MEANWHILE') this.open(sheet.id);
        return describeFormFailure(failure);
      },
    );
  }

  protected goBack() {
    if (this.position() > 0 && !this.change.sending())
      this.goTo(this.position() - 1);
  }

  protected skip() {
    const id = this.sheetId();
    if (!id || this.change.sending()) return;
    this.skippedIds.update((ids) => [...new Set([...ids, id])]);
    this.goTo(this.position() + 1);
  }

  /** The page was given to the wrong sheet: what was typed from it goes away too */
  protected detach({ id }: SheetPage) {
    const isSure = this.page.ask(
      'Détacher cette page ? La réponse de cette feuille sera effacée.',
    );
    if (!isSure) return;
    this.change.send(
      this.api.call('form_scans.detach', { params: { id } }),
      () => {
        this.toaster.show('Page détachée. Elle est de nouveau illisible.', {
          tone: 'success',
        });
        this.goTo(this.position() + 1);
      },
      describeFormFailure,
    );
  }

  protected load() {
    this.change.problem.set('');
    this.open(this.sheetId());
  }

  /** A sheet without any answer is never settled by a key pressed too fast */
  private saveFromKey() {
    if (!this.subjectIds().length)
      this.change.problem.set(
        'Aucune case n’est cochée. Pour l’accepter, utilisez le bouton « Laisser sans vœu ».',
      );
    else if (!this.isWhole()) this.change.problem.set(this.summary());
    else this.save();
  }

  private start() {
    const asked = this.feuille();
    const ids = this.store.toReview().map(({ sheet }) => sheet.id);
    const isReadable = this.store
      .served()
      .some(({ sheet }) => sheet.id === asked && !sheet.isOwnFamily);
    this.position.set(0);
    if (!asked || !isReadable) this.queue.set(ids);
    else if (!ids.includes(asked)) this.queue.set([asked]);
    else this.queue.set([asked, ...ids.filter((id) => id !== asked)]);
  }

  private goTo(position: number) {
    this.change.problem.set('');
    this.position.set(position);
    if (this.isOver()) this.store.reload();
    else this.zone()?.focus();
  }

  private open(id: string | undefined) {
    this.reading.unsubscribe();
    this.sheet.set(null);
    if (!id) return;
    this.reading = this.api
      .call('form_scans.show', { params: { id } })
      .subscribe({
        next: (sheet) => {
          this.sheet.set(sheet);
          this.catchKeys();
        },
        error: (failure: ApiFailure) =>
          this.change.problem.set(describeFormFailure(failure)),
      });
  }

  /** The keys work at once, unless the person is somewhere else on the page */
  private catchKeys() {
    if (document.activeElement === document.body) this.zone()?.focus();
  }

  private zoneOf(name: string | undefined) {
    return this.sheet()?.zones.find((zone) => zone.name === name);
  }

  private labelOf(id: string) {
    return (
      this.sheet()?.options.find((option) => option.id === id)?.label ?? ''
    );
  }
}
