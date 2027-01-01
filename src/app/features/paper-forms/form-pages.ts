import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeLine,
  AeLines,
  AeLineText,
  AeToaster,
  AeTotalBreakdown,
} from '@gadia/aether-ui';

import { listedName } from '@shared/person-name';
import { counted } from '@shared/texts';

import { AttachPage } from './attach-page';
import { FormFrame } from './form-frame';
import { FormStore } from './form-store';
import {
  explainUnreadable,
  PageRole,
  ROLES,
  ScannedPage,
  shortReview,
} from './form-texts';

const FIRST_LINES = 12;
const FOR_A_PERSON: PageRole[] = ['review', 'unreadable'];

interface PageLine {
  page: ScannedPage;
  name: string;
  detail: string;
  canReview: boolean;
}

/**
 * What became of every page that was scanned: the parts always add up to the total, so that nobody
 * wonders where a sheet went.
 */
@Component({
  selector: 'gadia-form-pages',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeEmptyState,
    AeLine,
    AeLines,
    AeLineText,
    AeTotalBreakdown,
    AttachPage,
    FormFrame,
    RouterLink,
  ],
  providers: [FormStore],
  templateUrl: './form-pages.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormPages {
  private readonly toaster = inject(AeToaster);
  protected readonly store = inject(FormStore);
  protected readonly counted = counted;

  readonly id = input.required<string>();

  protected readonly parts = computed(() =>
    ROLES.map(([id, { one, many, hint }]) => {
      const count = this.store
        .pages()
        .filter(({ page }) => page.role === id).length;
      return {
        id,
        count,
        hint,
        label: count > 1 ? many : one,
        needsAction: count > 0 && FOR_A_PERSON.includes(id),
      };
    }),
  );
  protected readonly todo = computed(() =>
    this.parts()
      .filter(({ needsAction }) => needsAction)
      .map(({ count, label }) => `${counted(count, 'page')} ${label}`)
      .join(' et '),
  );

  /** What waits for a person is open first, and the choice stays when the page reads itself again */
  protected readonly role = linkedSignal<PageRole, string | null>({
    source: () =>
      this.parts().find(({ needsAction }) => needsAction)?.id ?? 'read',
    computation: (first, before) => before?.value ?? first,
  });
  protected readonly isWhole = signal(false);
  protected readonly attached = signal<ScannedPage | null>(null);

  private readonly served = computed(
    () => new Map(this.store.served().map((pupil) => [pupil.sheet.id, pupil])),
  );
  protected readonly lines = computed(() => {
    const hasSeveral = this.store.scans().length > 1;
    return this.store
      .pages()
      .filter(({ page }) => page.role === this.role())
      .map(({ page, scan }): PageLine => {
        const place = `Page ${page.position}${hasSeveral ? ` de ${scan.name}` : ''}`;
        const pupil = page.sheetId && this.served().get(page.sheetId);
        if (!pupil)
          return {
            page,
            name: place,
            canReview: false,
            detail: this.explain(page),
          };
        const { sheet } = pupil;
        const isMine = page.role === 'review' && !sheet.isOwnFamily;
        const reason = isMine
          ? shortReview(sheet.review ?? [])
          : page.role === 'review' && 'Un collègue doit la relire';
        return {
          page,
          name: [listedName(pupil), pupil.class?.name]
            .filter(Boolean)
            .join(', '),
          detail: [place, reason].filter(Boolean).join('. '),
          canReview: isMine,
        };
      });
  });
  protected readonly shown = computed(() =>
    this.isWhole() ? this.lines() : this.lines().slice(0, FIRST_LINES),
  );
  protected readonly heading = computed(() => {
    const part = this.parts().find(({ id }) => id === this.role());
    return part ? `${counted(part.count, 'page')} ${part.label}` : '';
  });

  constructor() {
    effect(() => this.store.id.set(this.id()));
  }

  protected open(role: string | null) {
    this.role.set(role);
    this.isWhole.set(false);
  }

  protected finish() {
    this.attached.set(null);
    this.toaster.show('Page rattachée. Elle est maintenant à relire.', {
      tone: 'success',
    });
    this.store.reload();
  }

  private explain(page: ScannedPage) {
    if (page.role === 'unreadable') return explainUnreadable(page);
    return page.sheetId ? 'Un élève que vous ne suivez pas' : '';
  }
}
