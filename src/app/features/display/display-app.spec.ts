import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { BrowserPage } from '@core/browser-page';

import { DisplayApp } from './display-app';
import { DisplayContent } from './display-client';
import { DisplayErrors } from './display-errors';
import { CONTENT, lesson, message, NOW } from './testing';

const MINUTE = 60_000;
const READ = '/api/display';
const ALERT: NonNullable<DisplayContent['alert']> = {
  id: 'a1',
  state: 'running',
  heading: 'Évacuez',
  text: null,
  icon: 'warning',
  color: 'red',
  isDrill: false,
};

describe('Page of a display', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<DisplayApp>;
  let page: jasmine.SpyObj<BrowserPage>;
  let elapsed = 0;

  const text = () =>
    (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  const flush = async () => {
    for (let turn = 0; turn < 10; turn++) await Promise.resolve();
    fixture.detectChanges();
  };
  const pass = async (ms: number) => {
    elapsed += ms;
    jasmine.clock().tick(ms);
    await flush();
  };
  const headers = (nextIn = 30) => ({
    'X-Server-Time': new Date(NOW + elapsed).toISOString(),
    'X-Next-In': String(nextIn),
  });
  const reading = () => http.expectOne(({ url }) => url === READ);
  const answer = async (values: Partial<DisplayContent>, nextIn = 30) => {
    const data = { ...CONTENT, ...values };
    reading().flush({ success: true, data }, { headers: headers(nextIn) });
    await flush();
  };
  const cut = async () => {
    reading().error(new ProgressEvent('error'));
    await flush();
  };
  const cutFor = async (minutes: number) => {
    for (let count = 0; count < minutes * 6; count++) {
      await pass(10_000);
      for (const one of http.match(({ url }) => url === READ))
        one.error(new ProgressEvent('error'));
      await flush();
    }
  };

  beforeEach(async () => {
    elapsed = 0;
    jasmine.clock().install();
    spyOn(performance, 'now').and.callFake(() => 1000 + elapsed);
    page = jasmine.createSpyObj<BrowserPage>('BrowserPage', ['reload']);
    TestBed.configureTestingModule({
      imports: [DisplayApp],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: BrowserPage, useValue: page },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DisplayApp);
    await flush();
  });
  afterEach(() => {
    fixture.destroy();
    jasmine.clock().uninstall();
  });

  it('shows a code until somebody links it, and asks a new one in time', async () => {
    const refuse = async () => {
      reading().flush(
        { success: false, error: { status: 401, code: 'E_DISPLAY_UNLINKED' } },
        { status: 401, statusText: 'Unauthorized' },
      );
      await flush();
    };
    const give = async (code: string) => {
      const now = NOW + elapsed;
      http.expectOne('/api/display/code').flush({
        success: true,
        data: {
          code,
          now: new Date(now).toISOString(),
          expiresAt: new Date(now + 10 * MINUTE).toISOString(),
        },
      });
      await flush();
    };
    await refuse();
    await give('K7MP-X4RT');
    expect(text()).toContain('K7MP');
    await pass(5000);
    await refuse();
    http.expectNone('/api/display/code');
    elapsed += 10 * MINUTE;
    await pass(5000);
    await refuse();
    await give('ABCD-EFGH');
    expect(text()).toContain('ABCD');
    await pass(5000);
    await answer({});
    expect(text()).toContain('Lycée Marguerite-Yourcenar');
    expect(text()).not.toContain('ABCD');
  });

  it('waits for the answer before it asks again', async () => {
    await answer({});
    await pass(30_000);
    const slow = reading();
    await pass(14_000);
    http.expectNone(({ url }) => url === READ);
    slow.flush(null, { status: 204, statusText: 'Empty', headers: headers() });
    await flush();
    await pass(29_000);
    http.expectNone(({ url }) => url === READ);
    await pass(1000);
    expect(reading().request.params.get('known')).toBe('d1');
  });

  it('says how old it is, then drops the lessons, and comes back', async () => {
    const panel = {
      id: 'n',
      kind: 'day_changes' as const,
      hasLessonsLeft: true,
      changes: [],
    };
    const pages = [{ ...CONTENT.pages[0], panels: [panel] }];
    await answer({ pages });
    expect(text()).toContain('Aucun changement');
    await cutFor(5);
    expect(text()).toContain('Mis à jour à');
    expect(text()).toContain('Aucun changement');
    await cutFor(11);
    expect(text()).toContain('Informations non à jour');
    await pass(10_000);
    await answer({ pages });
    expect(text()).toContain('Aucun changement');
    expect(text()).not.toContain('Mis à jour à');
  });

  it('says that the lessons are over rather than that no room is free', async () => {
    const pagesOf = (isOpen: boolean) => {
      const kind = 'free_rooms' as const;
      const panel = { id: 'n', kind, isOpen, sites: [], rooms: [] };
      return [{ ...CONTENT.pages[0], panels: [panel] }];
    };
    await answer({ pages: pagesOf(true) });
    expect(text()).toContain('Aucune salle libre');
    await pass(30_000);
    await answer({ pages: pagesOf(false) });
    expect(text()).toContain('Pas de cours en ce moment');
    expect(text()).not.toContain('Aucune salle libre');
  });

  it('puts an alert first and tells the server that it shows it', async () => {
    const urgent = { ...message('u'), place: 'urgent' as const };
    const messages = { ...CONTENT.messages, urgent };
    await answer({ messages });
    expect(text()).toContain('Titre u');
    await pass(30_000);
    await answer({ messages, alert: ALERT }, 5);
    expect(text()).toContain('Évacuez');
    expect(text()).not.toContain('Titre u');
    await pass(5000);
    expect(reading().request.params.get('alert')).toBe('a1');
  });

  it('keeps an alert without the network, for two hours', async () => {
    await answer({ alert: ALERT }, 5);
    await cutFor(119);
    expect(text()).toContain('Évacuez');
    await cutFor(2);
    expect(text()).not.toContain('Évacuez');
  });

  it('stays black out of its hours', async () => {
    await answer({ isOff: true, pages: [] });
    expect(text().trim()).toBe('');
  });

  it('tells the device to cut the picture out of its hours, except for an alert', async () => {
    const said = spyOn(console, 'info');
    const words = () => said.calls.allArgs().flat();
    await answer({ isOff: true });
    expect(words()).toEqual(['gadia-display-power:off']);
    await pass(30_000);
    await answer({ isOff: true, alert: ALERT });
    expect(words().at(-1)).toBe('gadia-display-power:on');
  });

  it('shows the door of a room', async () => {
    const door = { room: 'B204', taken: [], lessons: [lesson()] };
    await answer({ door, pages: [] });
    expect(text()).toContain('B204');
    expect(text()).toContain('Libre');
  });

  it('loads a new version between two lessons, never during an alert', async () => {
    const pause = { kind: 'break' as const, name: null, next: null };
    await answer({});
    await pass(30_000);
    await answer({ release: '2' });
    expect(page.reload).not.toHaveBeenCalled();
    await pass(30_000);
    await answer({ release: '2', moment: pause, alert: ALERT }, 5);
    expect(page.reload).not.toHaveBeenCalled();
    await pass(5000);
    await answer({ release: '2', moment: pause });
    expect(page.reload).toHaveBeenCalled();
  });

  it('loads the page again after an error, once no alert is shown', async () => {
    spyOn(console, 'error');
    await answer({});
    TestBed.inject(DisplayErrors).handleError(new Error('Broken'));
    await pass(30_000);
    await answer({});
    expect(page.reload).not.toHaveBeenCalled();
    await pass(30_000);
    await answer({ alert: ALERT }, 5);
    expect(page.reload).not.toHaveBeenCalled();
    await pass(5000);
    await cut();
    expect(page.reload).not.toHaveBeenCalled();
    await pass(10_000);
    await answer({});
    expect(page.reload).toHaveBeenCalled();
  });

  it('forgets what the header said once it is too old', async () => {
    const next = { day: '2027-03-10', minute: 480 };
    await answer({ moment: { kind: 'over', name: null, next } });
    expect(text()).toContain('Demain');
    expect(text()).toContain('Semaine A');
    await cutFor(16);
    expect(text()).not.toContain('Demain');
    expect(text()).not.toContain('Semaine A');
  });

  it('takes the page of a proxy for a cut, not for a content', async () => {
    await answer({});
    await pass(30_000);
    reading().flush('<html></html>');
    await flush();
    expect(text()).toContain('Aucun message');
    await pass(10_000);
    await cut();
  });
});
