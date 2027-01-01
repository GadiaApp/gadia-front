import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  TemplateRef,
  untracked,
  viewChildren,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeCard,
  AeCheckbox,
  AeEmptyState,
  AeField,
  AeFooter,
  AeInlineQuestion,
  AeInput,
  AeModal,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import {
  AeDisplayPreview,
  AeDoorScreen,
  AeLayoutPicker,
  AePageStrip,
  AePanelPicker,
  AePanelSlot,
  PanelGroup,
  StripPage,
} from '@gadia/aether-ui/displays';
import { forkJoin, Subscription } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { School } from '@core/school';
import { Session } from '@core/session';
import { UnsavedWork } from '@core/unsaved-work';
import { DisplayPageView } from '@features/display/display-page';
import { hourOf, schoolTime, titleDay } from '@features/display/display-texts';
import { ACADEMIES } from '@features/school-year/academies';
import { describeDoor } from '@features/display/door-state';
import { ShownPage } from '@features/display/shown-pages';
import { injectChange } from '@shared/change';
import { PageLayout } from '@shared/page-layout';
import { listed } from '@shared/texts';

import {
  ChosenKind,
  describePage,
  Display,
  nameOfPanel,
  PANEL_NAMES,
  readTime,
  secondsOf,
  writeTime,
} from './display-names';
import {
  countRoomTurns,
  DraftPage,
  findMissing,
  newPage,
  newPanel,
  readPages,
  Room,
  SECONDS,
  Settings,
  splitRooms,
  turnSeconds,
  usedPanels,
  writePages,
} from './draft';
import { PanelSettings, Station } from './panel-settings';
import { samplePage, surroundingsOf } from './samples';

type Preview = Response<'displays.preview'>;
type Moment = DraftPage['moment'];

const PREVIEW_WAIT = 400;

const KIND_GROUPS: { label: string; kinds: ChosenKind[] }[] = [
  { label: 'Élèves', kinds: ['room_lessons', 'day_changes', 'free_rooms'] },
  {
    label: 'Vie de l’établissement',
    kinds: ['messages', 'next_dates', 'image', 'absent_teachers'],
  },
  { label: 'Autour de l’établissement', kinds: ['departures', 'weather'] },
  { label: 'Salle des professeurs', kinds: ['open_substitutions'] },
];

const THEMES: { value: Display['theme']; label: string }[] = [
  { value: 'light', label: 'Toujours claires' },
  { value: 'dark', label: 'Toujours sombres' },
  { value: 'sun', label: 'Sombres quand il fait nuit' },
  { value: 'hours', label: 'Sombres entre deux heures' },
];
const [DARK_FROM, DARK_UNTIL] = [18 * 60, 8 * 60];

function findMissingTheme({
  theme,
  darkFromMinute: from,
  darkUntilMinute: until,
  academy,
}: Pick<Display, 'theme' | 'darkFromMinute' | 'darkUntilMinute' | 'academy'>) {
  if (theme === 'sun' && !academy)
    return 'Choisissez l’académie, pour l’heure du coucher du soleil.';
  if (theme !== 'hours') return '';
  if (from === null || until === null)
    return 'Choisissez les heures des couleurs sombres.';
  return from === until ? 'Les couleurs sombres doivent durer un moment.' : '';
}

const MOMENTS: { value: Moment; label: string }[] = [
  { value: 'always', label: 'Tout le temps' },
  { value: 'morning', label: 'Le matin' },
  { value: 'afternoon', label: 'L’après-midi' },
  { value: 'range', label: 'Entre deux heures' },
];

/**
 * Chooses what a display shows, page by page, with the real page next to it.
 */
@Component({
  selector: 'gadia-compose',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeCard,
    AeCheckbox,
    AeDisplayPreview,
    AeDoorScreen,
    AeEmptyState,
    AeField,
    AeFooter,
    AeInlineQuestion,
    AeInput,
    AeLayoutPicker,
    AeModal,
    AePageStrip,
    AePanelPicker,
    AePanelSlot,
    AeSkeletonRows,
    DisplayPageView,
    PageLayout,
    PanelSettings,
    RouterLink,
  ],
  templateUrl: './compose.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Compose {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  private readonly router = inject(Router);
  private readonly work = inject(UnsavedWork);
  private readonly school = inject(School);
  private readonly session = inject(Session);
  private readonly abilities = inject(Abilities);
  protected readonly change = injectChange();

  /** From the address */
  readonly id = input.required<string>();

  protected readonly display = signal<Display | null>(null);
  protected readonly isMissing = signal(false);
  protected readonly problem = signal('');
  protected readonly rooms = signal<Room[]>([]);
  protected readonly sites = signal<Response<'sites.index'>>([]);

  protected readonly pages = signal<DraftPage[]>([]);
  protected readonly selected = signal<string | undefined>(undefined);
  protected readonly values = signal<Omit<
    Display,
    'id' | 'kind' | 'version' | 'pages' | 'isOnline' | 'lastSeenAt' | 'power'
  > | null>(null);
  private readonly saved = signal('');
  protected readonly isRemoving = signal(false);

  /** The panel that is being chosen, from 0 */
  protected readonly choosing = signal<number | null>(null);

  /** Where to put the absent teachers, once it is confirmed */
  protected readonly confirming = signal<number | null>(null);

  protected readonly now = signal(Date.now());
  protected readonly preview = signal<Preview | null>(null);
  private readonly thumbs = viewChildren<TemplateRef<unknown>>('thumb');
  private readonly samples = viewChildren<TemplateRef<unknown>>('sample');

  protected readonly page = computed(() =>
    this.pages().find(({ id }) => id === this.selected()),
  );
  private readonly at = computed(() =>
    this.pages().findIndex(({ id }) => id === this.selected()),
  );
  protected readonly slots = computed(() => {
    const page = this.page();
    return page ? usedPanels(page) : [];
  });

  /** The pages in the order of the draft, as the API has filled them */
  protected readonly drawn = computed<(ShownPage | undefined)[]>(() => {
    const filled = this.preview()?.pages ?? [];
    return this.pages().map(({ id }, index) => {
      const page = filled[index];
      return page && { ...page, id };
    });
  });
  protected readonly shown = computed(() => this.drawn()[this.at()]);
  protected readonly strip = computed<StripPage[]>(() =>
    this.pages().map((page) => ({
      id: page.id,
      label: usedPanels(page)
        .map(({ kind }) => nameOfPanel(kind))
        .join(', '),
      detail:
        this.pages().length > 1 ? describePage(page) : 'Toujours affichée',
      preview: this.thumbs()[this.pages().indexOf(page)],
    })),
  );
  protected readonly turn = computed(() => {
    const pages = this.pages();
    if (pages.length < 2)
      return 'Une seule page : elle reste affichée tout le temps.';
    const seconds = turnSeconds(pages);
    const [minutes, rest] = [Math.floor(seconds / 60), seconds % 60];
    const length = minutes
      ? `${minutes} min${rest ? ` ${rest} s` : ''}`
      : `${rest} secondes`;
    return `${pages.length} pages se suivent. Un tour complet dure ${length}.`;
  });

  protected readonly kinds = Object.keys(PANEL_NAMES) as ChosenKind[];
  protected readonly samplePage = samplePage;
  protected readonly sampleAround = computed(() =>
    surroundingsOf(this.school.identity()),
  );
  protected readonly groups = computed<PanelGroup<ChosenKind>[]>(() =>
    KIND_GROUPS.map(({ label, kinds }) => ({
      label,
      options: kinds
        .filter((kind) => kind !== 'absent_teachers' || this.canShowAbsences())
        .filter((kind) => kind !== 'open_substitutions' || this.hasOffers())
        .filter((kind) => kind !== 'departures' || this.stations().length)
        .filter((kind) => kind !== 'weather' || this.hasWeather())
        .map((kind) => ({
          value: kind,
          label: PANEL_NAMES[kind],
          preview: this.samples()[this.kinds.indexOf(kind)],
        })),
    })).filter(({ options }) => options.length),
  );

  /** The school has to turn the offers on first, in its settings */
  private readonly hasOffers = signal(false);
  private readonly hasWeather = signal(false);

  /** Those that the school has chosen in its settings */
  protected readonly stations = signal<Station[]>([]);

  /** Every visitor reads these names: only the management decides it */
  protected readonly canShowAbsences = computed(
    () =>
      this.abilities.can('display.manage') &&
      (this.session.account()?.roles.includes('management') ?? false),
  );

  protected readonly missing = computed(() => {
    const values = this.values();
    if (!values?.name.trim()) return 'Donnez un nom à l’écran.';
    const { onFromMinute: from, onUntilMinute: until } = values;
    if ((from === null) !== (until === null))
      return 'Choisissez l’heure où l’écran s’allume et celle où il s’éteint.';
    if (from !== null && until !== null && from >= until)
      return 'L’écran doit s’éteindre après s’être allumé.';
    const reasonOfTheme = findMissingTheme(values);
    if (reasonOfTheme) return reasonOfTheme;
    const pages = this.pages();
    const index = pages.findIndex((page) => findMissing(page));
    if (index < 0) return '';
    const reason = findMissing(pages[index]);
    return pages.length > 1 ? `Page ${index + 1} : ${reason}` : reason;
  });
  protected readonly isChanged = computed(
    () => this.values() !== null && this.fingerprint() !== this.saved(),
  );

  protected readonly door = computed(() => {
    const preview = this.preview();
    if (!preview?.door) return null;
    const { day, minute } = schoolTime(this.now(), preview.zone);
    return {
      room: preview.door.room,
      time: hourOf(minute),
      date: titleDay(day),
      ...describeDoor(preview.door, preview.moment, minute),
    };
  });

  protected readonly seconds = SECONDS;
  protected readonly themes = THEMES;
  protected readonly academies = Object.entries(ACADEMIES);
  protected readonly secondsOf = secondsOf;
  protected readonly moments = MOMENTS;
  protected readonly nameOfPanel = nameOfPanel;
  protected readonly readTime = readTime;
  protected readonly writeTime = writeTime;

  /** The academy of another display is surely the right one */
  private knownAcademy: Display['academy'] = null;

  private pending = Subscription.EMPTY;
  private drawing = Subscription.EMPTY;
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    this.api.call('substitution_offers.show_setting').subscribe({
      next: ({ isOn }) => this.hasOffers.set(isOn),
      error: () => {},
    });
    this.api.call('weather.show').subscribe({
      next: ({ hasKey, town }) => this.hasWeather.set(hasKey && !!town),
      error: () => {},
    });
    this.api.call('transit.show').subscribe({
      next: ({ networks }) =>
        this.stations.set(networks.flatMap(({ stations }) => stations)),
      error: () => {},
    });
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
    effect(() => {
      const isReady = this.values() !== null && !this.missing();
      this.fingerprint();
      clearTimeout(this.timer);
      if (isReady) this.timer = setTimeout(() => this.draw(), PREVIEW_WAIT);
    });
    effect(() => this.work.exists.set(this.isChanged()));
    const clock = setInterval(() => this.now.set(Date.now()), 20_000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(clock);
      clearTimeout(this.timer);
      this.pending.unsubscribe();
      this.drawing.unsubscribe();
      this.work.exists.set(false);
    });
  }

  private fingerprint() {
    return JSON.stringify([this.values(), writePages(this.pages())]);
  }

  protected load() {
    this.pending.unsubscribe();
    this.problem.set('');
    this.pending = forkJoin({
      displays: this.api.call('displays.index'),
      rooms: this.api.call('rooms.index'),
      sites: this.api.call('sites.index'),
    }).subscribe({
      next: ({ displays, rooms, sites }) => {
        this.knownAcademy =
          displays.find(({ academy }) => academy !== null)?.academy ?? null;
        this.rooms.set(rooms);
        this.sites.set(sites);
        const found = displays.find(({ id }) => id === this.id());
        this.isMissing.set(!found);
        if (found) this.open(found);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  private open(display: Display) {
    const {
      name,
      place,
      roomId,
      orientation,
      theme,
      darkFromMinute,
      darkUntilMinute,
      academy,
      isStill,
      showsTeachers,
      onFromMinute,
      onUntilMinute,
    } = display;
    this.display.set(display);
    this.values.set({
      name,
      place,
      roomId,
      orientation,
      theme,
      darkFromMinute,
      darkUntilMinute,
      academy,
      isStill,
      showsTeachers,
      onFromMinute,
      onUntilMinute,
    });
    this.pages.set(readPages(display));
    this.selected.set(this.pages()[0]?.id);
    this.saved.set(this.fingerprint());
  }

  /** The draft, without the name, as the display would show it now */
  private draw() {
    const { name: _name, ...values } = this.values()!;
    const body = { ...values, pages: writePages(this.pages()) };
    this.drawing.unsubscribe();
    this.drawing = this.api
      .call('displays.preview', { params: { id: this.id() }, body })
      .subscribe({
        next: (preview) => {
          this.now.set(Date.now());
          this.preview.set(preview);
        },
        error: (failure: ApiFailure) =>
          this.change.problem.set(describeFailure(failure)),
      });
  }

  protected set(values: Partial<NonNullable<ReturnType<typeof this.values>>>) {
    this.values.update((former) => former && { ...former, ...values });
  }

  /** Each way to choose the colours only has its own settings */
  protected chooseTheme(theme: string) {
    const isHours = theme === 'hours';
    this.set({
      theme: theme as Display['theme'],
      darkFromMinute: isHours ? DARK_FROM : null,
      darkUntilMinute: isHours ? DARK_UNTIL : null,
      academy: theme === 'sun' ? this.knownAcademy : null,
    });
  }

  protected chooseAcademy(academy: string) {
    this.set({ academy: (academy || null) as Display['academy'] });
  }

  protected reorder(strip: StripPage[]) {
    const pages = this.pages();
    this.pages.set(
      strip.flatMap(({ id }) => pages.filter((page) => page.id === id)),
    );
  }

  protected addPage() {
    const page = newPage();
    this.pages.update((pages) => [...pages, page]);
    this.selected.set(page.id);
    this.choosing.set(0);
  }

  protected changePage(values: Partial<DraftPage>) {
    this.pages.update((pages) =>
      pages.map((page) =>
        page.id === this.selected() ? { ...page, ...values } : page,
      ),
    );
  }

  protected chooseMoment(moment: string) {
    const isRange = moment === 'range';
    this.changePage({
      moment: moment as Moment,
      fromMinute: isRange ? 480 : null,
      untilMinute: isRange ? 810 : null,
    });
  }

  protected choose(kind: ChosenKind | null) {
    const index = this.choosing();
    if (kind === null || index === null) return;
    this.choosing.set(null);
    const isKnown = this.pages().some((page) =>
      usedPanels(page).some((panel) => panel.kind === 'absent_teachers'),
    );
    if (kind === 'absent_teachers' && !isKnown) this.confirming.set(index);
    else this.putPanel(index, kind);
  }

  protected confirmAbsences() {
    this.putPanel(this.confirming()!, 'absent_teachers');
    this.confirming.set(null);
  }

  private putPanel(index: number, kind: ChosenKind) {
    const panels = this.page()!.panels.map((panel, at) =>
      at === index && panel.kind !== kind ? newPanel(kind) : panel,
    );
    this.changePage({ panels });
  }

  protected setPanel(index: number, settings: Settings) {
    const panels = this.page()!.panels.map((panel, at) =>
      at === index ? { ...panel, settings } : panel,
    );
    this.changePage({ panels });
  }

  protected turnsOf(index: number) {
    return countRoomTurns(this.page()!, index, this.values()!.orientation);
  }

  protected split(index: number) {
    const parts = splitRooms(this.page()!, index);
    this.pages.update((pages) =>
      pages.flatMap((page) => (page.id === parts[0].id ? parts : [page])),
    );
  }

  protected save() {
    const [display, values] = [this.display(), this.values()];
    if (!display || !values || this.missing()) return;
    const body = {
      ...values,
      name: values.name.trim(),
      place: values.place?.trim() || null,
      version: display.version,
      pages: writePages(this.pages()),
    };
    const params = { id: display.id };
    this.change.send(this.api.call('displays.update', { params, body }), () =>
      this.leave('Écran mis à jour dans la minute.'),
    );
  }

  protected remove() {
    const params = { id: this.id() };
    this.change.send(
      this.api.call('displays.remove', { params }),
      ({ emptyAlerts }) => {
        this.leave('Écran retiré. Il affiche de nouveau un code.');
        if (emptyAlerts.length)
          this.toaster.show(
            `Plus aucun écran pour l’alerte ${listed(emptyAlerts)}. Choisissez-en un autre dans les réglages des alertes.`,
            { tone: 'warning' },
          );
      },
    );
  }

  private leave(text: string) {
    this.saved.set(this.fingerprint());
    this.work.exists.set(false);
    this.toaster.show(text, { tone: 'success' });
    this.router.navigate(['/ecrans']);
  }
}
