import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { BrowserPage } from '@core/browser-page';

import { App } from './app';
import { appConfig } from './app.config';

export const PAUL = {
  step: 'done',
  login: 'paul.martin',
  firstName: 'Paul',
  lastName: 'Martin',
  roles: ['guardian'],
  actions: ['pupil.identity', 'pupil.record'],
  canLend: false,
  elsewhere: [] as object[],
  asksDevice: false,
  isShared: false,
  openedAt: '2026-12-24T08:00:00.000Z',
};

/** Shows the pages as on a computer, whatever the size of the window of the tests */
export function useComputer() {
  spyOn(window, 'matchMedia').and.returnValue({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  } as unknown as MediaQueryList);
}

/**
 * The whole application in a test, with a false API and without any page load.
 */
export class TestApp {
  readonly page = jasmine.createSpyObj<BrowserPage>('BrowserPage', [
    'open',
    'reload',
    'print',
    'save',
    'ask',
    'copy',
    'confirmLeaving',
  ]);
  school: {
    name: string | null;
    logo: string | null;
    canSendMail: boolean;
    contact?: { phone: string | null; hours: string | null };
  } = {
    name: null,
    logo: null,
    canSendMail: false,
  };

  /** How the sign-in page lets people come in */
  methods: { isGadiaOpen: boolean; providers: { id: string; name: string }[] } =
    { isGadiaOpen: true, providers: [] };

  /** How the person who is signed in can come in */
  ways: {
    links: object[];
    providers: { id: string; name: string }[];
    hasPassword: boolean;
    canHavePassword: boolean;
  } = {
    links: [],
    providers: [],
    hasPassword: true,
    canHavePassword: true,
  };

  /** What the home page tells of the next days. Null when the test answers by itself. */
  changes: object[] | null = [];
  /** Lessons offered to several teachers. Null when the test answers by itself. */
  offers: { isOn: boolean } | null = { isOn: false };

  /** Networks and town of the displays. Null when the test answers by itself. */
  outside: { networks: object[]; hasKey: boolean; town: string | null } | null =
    { networks: [], hasKey: false, town: null };

  /** What the management reads about the ways into Gadia */
  signInChanges: object[] = [];
  readonly http: HttpTestingController;
  readonly fixture: ComponentFixture<App>;
  readonly element: HTMLElement;

  constructor() {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        ...appConfig.providers,
        provideHttpClientTesting(),
        { provide: BrowserPage, useValue: this.page },
      ],
    });
    this.http = TestBed.inject(HttpTestingController);
    this.fixture = TestBed.createComponent(App);
    this.element = this.fixture.nativeElement;
    document.body.append(this.element);
    this.fixture.autoDetectChanges();
  }

  /**
   * Lets the page load and draw itself. "whenStable" would also wait for the answers of the
   * API, that only the test gives.
   */
  async settle() {
    for (const request of this.http.match(
      ({ url, method }) => url === '/api/school' && method === 'GET',
    ))
      request.flush({ success: true, data: this.school });
    const router = TestBed.inject(Router);
    do await new Promise((resolve) => setTimeout(resolve, 20));
    while (router.currentNavigation());
    await new Promise((resolve) => setTimeout(resolve, 20));
    for (const [url, data] of [
      ['/api/account/links', this.ways],
      ['/api/sign-in-changes', this.signInChanges],
      ['/api/auth/methods', this.methods],
    ] as const) {
      for (const request of this.http.match(url))
        if (!request.cancelled) request.flush({ success: true, data });
      this.fixture.detectChanges();
    }
    this.settleOffers();
    this.settleOutside();
    if (!this.changes) return;
    const schedules = this.changes;
    for (const request of this.http.match('/api/schedules/changes'))
      if (!request.cancelled)
        request.flush({ success: true, data: { schedules } });
    this.fixture.detectChanges();
  }

  private settleOffers() {
    if (!this.offers) return;
    const data = { ...this.offers, offers: [] };
    const found = this.http.match(
      ({ url, method }) =>
        method === 'GET' && /substitution-offers$|\/offers$/.test(url),
    );
    for (const request of found)
      if (!request.cancelled) request.flush({ success: true, data });
    this.fixture.detectChanges();
  }

  private settleOutside() {
    if (!this.outside) return;
    const data = this.outside;
    const found = this.http.match(({ url, method }) =>
      method === 'GET' ? /settings\/(transit|weather)$/.test(url) : false,
    );
    for (const request of found)
      if (!request.cancelled) request.flush({ success: true, data });
    this.fixture.detectChanges();
  }

  async answer(url: string, data: unknown) {
    this.http.expectOne(url).flush({ success: true, data });
    await this.settle();
  }

  async refuse(
    url: string,
    status: number,
    code: string,
    more: { rule?: string; wait?: number; needs?: string } = {},
  ) {
    const fields = more.rule ? [{ field: 'password', rule: more.rule }] : [];
    const headers: Record<string, string> = more.wait
      ? { 'Retry-After': String(more.wait) }
      : {};
    this.http.expectOne(url).flush(
      {
        success: false,
        error: {
          status,
          code,
          message: 'Refused',
          fields,
          needs: more.needs,
        },
      },
      { status, statusText: 'Refused', headers },
    );
    await this.settle();
  }

  async cut(url: string) {
    this.http.expectOne(url).error(new ProgressEvent('error'));
    await this.settle();
  }

  text() {
    return (this.element.textContent ?? '').replace(/\s+/g, ' ');
  }

  title() {
    return this.element.querySelector('h1')?.textContent?.trim();
  }

  field(label: string) {
    const found =
      this.element.querySelector(`select[aria-label="${label}"]`) ??
      [...this.element.querySelectorAll('label')].find((one) =>
        one.textContent?.trim().startsWith(label),
      )?.control;
    if (!found) throw new Error(`No field is named ${label}`);
    return found as HTMLInputElement;
  }

  type(label: string, value: string) {
    const input = this.field(label);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /** The school and the main menu, in the column of a computer */
  get menu() {
    const pages = '[aria-label="Navigation principale"]';
    return this.element.querySelector(pages)!.parentElement!;
  }

  button(name: string) {
    const found = [
      ...this.element.querySelectorAll<HTMLElement>('button, a'),
    ].find(
      (one) =>
        (one.getAttribute('aria-label') ?? one.textContent)?.trim() === name,
    );
    if (!found) throw new Error(`No button is named ${name}`);
    return found;
  }

  async click(name: string) {
    this.button(name).click();
    await this.settle();
  }
}
