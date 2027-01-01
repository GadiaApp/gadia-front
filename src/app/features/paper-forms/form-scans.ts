import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeChecklist,
  AeChecklistItem,
  AeEmptyState,
  AeFileDrop,
  AeIcon,
  AeLine,
  AeLines,
  AeLineText,
} from '@gadia/aether-ui';
import { catchError, concatMap, from, map, Observable, of, tap } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { injectChange } from '@shared/change';
import { formatMoment } from '@shared/dates';
import { counted } from '@shared/texts';

import { FormFrame } from './form-frame';
import { FormStore } from './form-store';
import {
  describeFormFailure,
  explainFile,
  MOST_SCAN_BYTES,
  Scan,
  SCAN_PROBLEMS,
  TOO_LARGE,
  WRONG_KIND,
} from './form-texts';

interface Refusal {
  file: string;
  heading: string;
  advice: string;
}

/**
 * Receives the scans of a form, one file after another, and shows how far their reading is. A file
 * that is refused does not stop the next ones.
 */
@Component({
  selector: 'gadia-form-scans',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeChecklist,
    AeChecklistItem,
    AeEmptyState,
    AeFileDrop,
    AeIcon,
    AeLine,
    AeLines,
    AeLineText,
    FormFrame,
    RouterLink,
  ],
  providers: [FormStore],
  templateUrl: './form-scans.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormScans {
  private readonly api = inject(ApiClient);
  private readonly destroyed = inject(DestroyRef);
  protected readonly store = inject(FormStore);
  protected readonly change = injectChange();
  protected readonly counted = counted;
  protected readonly formatMoment = formatMoment;
  protected readonly problems = SCAN_PROBLEMS;

  readonly id = input.required<string>();

  protected readonly sending = signal<string | null>(null);
  protected readonly problem = signal('');
  protected readonly refusals = signal<Refusal[]>([]);

  /** The last scan first: it is the one that the person waits for */
  protected readonly scans = computed(() => [...this.store.scans()].reverse());
  protected readonly isDone = computed(
    () =>
      !this.store.isReading() &&
      !this.store.scans().some(({ state }) => state === 'failed') &&
      this.store.scans().some(({ state }) => state === 'read'),
  );

  constructor() {
    effect(() => this.store.id.set(this.id()));
  }

  protected send(files: File[]) {
    if (this.sending() !== null) return;
    this.problem.set('');
    from(files)
      .pipe(
        concatMap((file) => this.upload(file)),
        takeUntilDestroyed(this.destroyed),
      )
      .subscribe({
        error: (failure: ApiFailure) => {
          this.problem.set(describeFormFailure(failure));
          this.end();
        },
        complete: () => this.end(),
      });
  }

  protected refuse(files: File[]) {
    for (const { name } of files) this.keep({ file: name, ...WRONG_KIND });
  }

  protected ignore(name: string) {
    this.refusals.update((list) => list.filter(({ file }) => file !== name));
  }

  protected percentOf({ pagesRead, pageCount }: Scan) {
    return pageCount ? (pagesRead / pageCount) * 100 : undefined;
  }

  protected progressOf({ pagesRead, pageCount }: Scan) {
    return pageCount ? `Page ${pagesRead} sur ${pageCount}` : 'En attente';
  }

  protected retry({ id }: Scan) {
    this.change.send(
      this.api.call('form_scans.retry', { params: { id } }),
      () => this.store.reload(),
      describeFormFailure,
    );
  }

  /** The next files are still sent when the problem comes from this one */
  private upload(file: File): Observable<void> {
    if (file.size > MOST_SCAN_BYTES) {
      this.keep({ file: file.name, ...TOO_LARGE });
      return of(undefined);
    }
    this.sending.set(file.name);
    const body = new FormData();
    body.append('file', file);
    const params = { id: this.id() };
    return this.api.call('form_scans.create', { params, body }).pipe(
      tap(() => this.ignore(file.name)),
      map(() => undefined),
      catchError((failure: ApiFailure) => {
        const reason = explainFile(failure);
        if (!reason) throw failure;
        this.keep({ file: file.name, ...reason });
        return of(undefined);
      }),
    );
  }

  private keep(refusal: Refusal) {
    this.ignore(refusal.file);
    this.refusals.update((list) => [...list, refusal]);
  }

  private end() {
    this.sending.set(null);
    this.store.reload();
  }
}
