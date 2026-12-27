import {
  computed,
  Directive,
  inject,
  Injector,
  input,
  OnInit,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { displayPages } from '@gadia/aether-ui/displays';

/**
 * Cuts the list of a panel into pages that follow each other, when it is too long.
 */
@Directive({ selector: '[gadiaPaged]', exportAs: 'paged' })
export class Paged<Item> implements OnInit {
  private readonly injector = inject(Injector);
  private readonly turns = signal<ReturnType<typeof displayPages<Item>> | null>(
    null,
  );

  readonly items = input.required<Item[]>({ alias: 'gadiaPaged' });
  readonly perPage = input.required<number>();

  readonly shown = computed(
    () => this.turns()?.shown() ?? this.items().slice(0, this.perPage()),
  );
  readonly page = computed(() => this.turns()?.page() ?? 1);
  readonly pages = computed(() => this.turns()?.pages() ?? 1);

  ngOnInit() {
    runInInjectionContext(this.injector, () =>
      this.turns.set(displayPages(this.items, this.perPage())),
    );
  }
}
