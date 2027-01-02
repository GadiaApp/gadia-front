import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeBanner,
  AeButton,
  AeFileDrop,
  AeLine,
  AeLines,
  AeLineText,
  AeLink,
  AeNote,
  AePageSection,
  AeProgress,
  AeSegmentedControl,
} from '@gadia/aether-ui';
import { firstValueFrom } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { Api } from '@core/api.types';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { PageLayout } from '@shared/page-layout';
import { listedName } from '@shared/person-name';
import { PHOTO_KINDS, photoBody, shrinkPhoto } from '@shared/photo-file';
import { counted } from '@shared/texts';

import { sortFiles } from './photo-texts';

type Asked = Api['photos.match']['body'];

const KINDS: { value: Asked['kind']; label: string }[] = [
  { value: 'pupils', label: 'Élèves' },
  { value: 'teachers', label: 'Professeurs' },
  { value: 'staff', label: 'Personnels' },
];
const RULES: { value: Asked['rule']; label: string }[] = [
  { value: 'name', label: 'Nom et prénom' },
  { value: 'number', label: 'Numéro national' },
];

/**
 * Gives the photos of a folder to the right people, from the names of the files.
 */
@Component({
  selector: 'gadia-photo-import',
  imports: [
    AeBanner,
    AeButton,
    AeFileDrop,
    AeLine,
    AeLines,
    AeLineText,
    AeLink,
    AeNote,
    AePageSection,
    AeProgress,
    AeSegmentedControl,
    PageLayout,
    RouterLink,
  ],
  templateUrl: './photo-import.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoImport {
  private readonly api = inject(ApiClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly change = injectChange();
  protected readonly kinds = KINDS;
  protected readonly rules = RULES;
  protected readonly accepted = PHOTO_KINDS;
  protected readonly counted = counted;
  protected readonly listedName = listedName;

  protected readonly kind = signal<Asked['kind']>('pupils');
  protected readonly rule = signal<Asked['rule']>('name');
  protected readonly files = signal<File[]>([]);
  protected readonly answer = signal<Response<'photos.match'> | null>(null);
  protected readonly sorted = computed(() => {
    const answer = this.answer();
    return answer && sortFiles(this.files(), answer.matches);
  });

  /** Null when nothing is being sent */
  protected readonly sent = signal<number | null>(null);
  protected readonly saved = signal<number | null>(null);
  protected readonly failures = signal<{ name: string; text: string }[]>([]);

  protected chooseKind(kind: Asked['kind'] | null) {
    if (!kind) return;
    this.kind.set(kind);
    if (kind !== 'pupils') this.rule.set('name');
    this.answer.set(null);
  }

  protected chooseRule(rule: Asked['rule'] | null) {
    if (!rule) return;
    this.rule.set(rule);
    this.answer.set(null);
  }

  /** A folder also holds files that are not photos */
  protected choose(files: File[]) {
    this.files.set(
      files.filter(({ type }) => this.accepted.includes(type || '?')),
    );
    this.answer.set(null);
    this.saved.set(null);
    this.failures.set([]);
  }

  protected chooseFolder(field: HTMLInputElement) {
    this.choose([...(field.files ?? [])]);
    field.value = '';
  }

  protected match() {
    const names = this.files().map(({ name }) => name);
    const body = { kind: this.kind(), rule: this.rule(), names };
    this.change.send(this.api.call('photos.match', { body }), (answer) =>
      this.answer.set(answer),
    );
  }

  /** One after the other: a whole school would be too much at once. A refusal stops nothing. */
  protected async save() {
    const ready = this.sorted()?.ready ?? [];
    const failures: { name: string; text: string }[] = [];
    this.sent.set(0);
    for (const { file, person } of ready) {
      if (this.destroyRef.destroyed) return;
      const text = await this.send(file, person.id);
      if (text) failures.push({ name: file.name, text });
      this.sent.update((count) => (count ?? 0) + 1);
    }
    this.failures.set(failures);
    this.saved.set(ready.length - failures.length);
    this.sent.set(null);
    this.files.set([]);
    this.answer.set(null);
  }

  /** Why the photo is not saved, or nothing */
  private async send(file: File, id: string): Promise<string> {
    let photo: Blob;
    try {
      photo = await shrinkPhoto(file);
    } catch {
      return 'Ce fichier n’est pas une image que Gadia sait lire.';
    }
    try {
      const call = { params: { id }, body: photoBody(photo) };
      await firstValueFrom(this.api.call('photos.put', call));
      return '';
    } catch (failure) {
      return describeFailure(failure as ApiFailure);
    }
  }
}
