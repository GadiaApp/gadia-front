import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AeBanner,
  AePageSection,
  AeSettingRow,
  AeSwitch,
} from '@gadia/aether-ui';
import { forkJoin, map, of, switchMap } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { nameOf } from '@shared/person-name';

interface Child {
  id: string;
  name: string;
  isAllowed: boolean;
}

/**
 * Lets a guardian say whether the school can use the photo of each child.
 */
@Component({
  selector: 'gadia-child-photos',
  imports: [AeBanner, AePageSection, AeSettingRow, AeSwitch],
  template: `
    @if (problem() || change.problem(); as text) {
      <ae-banner tone="danger">{{ text }}</ae-banner>
    }
    @if (children().length) {
      <ae-page-section
        heading="Droit à l’image"
        detail="La photo sert au trombinoscope. Seuls les professeurs et le personnel de l’établissement la voient."
      >
        @for (child of children(); track child.id) {
          <ae-setting-row
            [label]="
              'J’autorise l’utilisation de la photographie de ' + child.name
            "
            description="Si vous refusez, la photo est effacée."
          >
            <ae-switch
              [aria-label]="
                'J’autorise l’utilisation de la photographie de ' + child.name
              "
              [value]="child.isAllowed"
              [disabled]="change.sending()"
              (valueChange)="allow(child, $event)"
            />
          </ae-setting-row>
        }
      </ae-page-section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChildPhotos {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();
  protected readonly children = signal<Child[]>([]);
  protected readonly problem = signal('');

  constructor() {
    this.api
      .call('family_attendance.index')
      .pipe(
        map(({ children }) => children.filter(({ canJustify }) => canJustify)),
        switchMap((children) =>
          children.length
            ? forkJoin(children.map(({ pupil }) => this.read(pupil)))
            : of([]),
        ),
        takeUntilDestroyed(),
      )
      .subscribe({
        next: (children) => this.children.set(children),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected allow({ id }: Child, isAllowed: boolean) {
    const call = { params: { id }, body: { isAllowed } };
    this.change.send(this.api.call('photos.allow_child', call), () =>
      this.children.update((children) =>
        children.map((one) => (one.id === id ? { ...one, isAllowed } : one)),
      ),
    );
  }

  private read(pupil: { id: string; firstName: string; lastName: string }) {
    const { id } = pupil;
    return this.api
      .call('photos.child', { params: { id } })
      .pipe(map(({ isAllowed }) => ({ id, name: nameOf(pupil), isAllowed })));
  }
}
