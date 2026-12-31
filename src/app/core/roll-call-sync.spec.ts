import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { BrowserPage } from './browser-page';
import {
  addSending,
  KeptLesson,
  KeptRollCalls,
  readHere,
} from './kept-roll-calls';
import { describeOutcome, PRESENT, RollCall } from './roll-call-content';
import { Received, RollCallSync } from './roll-call-sync';
import { Session } from './session';
import { SharedComputer } from './shared-computer';

const ACCOUNT = {
  step: 'done',
  login: 'ada.martin',
  firstName: 'Ada',
  lastName: 'Martin',
  roles: ['teacher'],
  actions: ['attendance.call', 'timetable.view'],
};

const dayAt = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('sv');
const TODAY = dayAt(0);

const sendingOf = (id: string) => ({
  body: { id, deviceTime: new Date().toISOString(), pupils: [] },
  isTried: false,
});

const lessonOf = (id: string, more: Partial<KeptLesson> = {}): KeptLesson => ({
  login: ACCOUNT.login,
  id,
  day: TODAY,
  title: '2de B, Anglais',
  author: { id: 'me', firstName: 'Ada', lastName: 'Martin' },
  content: { pupils: [{ firstName: 'Léa' }] } as unknown as RollCall,
  draft: [],
  isCorrecting: false,
  waiting: [],
  refusal: null,
  ...more,
});

const urlOf = (id: string) => `/api/occurrences/${id}/roll-call`;

describe('Roll calls on the device', () => {
  let http: HttpTestingController;
  let kept: KeptRollCalls;
  let page: jasmine.SpyObj<BrowserPage>;

  beforeEach(() => {
    page = jasmine.createSpyObj<BrowserPage>('BrowserPage', ['open', 'reload']);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: BrowserPage, useValue: page },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    kept = TestBed.inject(KeptRollCalls);
  });

  afterEach(async () => {
    localStorage.clear();
    for (const login of [ACCOUNT.login, 'bo.petit'])
      for (const { id } of await kept.lessonsOf(login))
        await kept.change(login, id, () => null);
    await kept.clean(null, TODAY);
  });

  const put = (lesson: KeptLesson) =>
    kept.change(lesson.login, lesson.id, () => lesson);

  const keepDay = (day = TODAY) =>
    kept.keepDay({
      login: ACCOUNT.login,
      account: ACCOUNT as never,
      today: { day, lessons: [] },
      readAt: Date.now(),
    });

  const until = async (isDone: () => boolean) => {
    for (let count = 0; count < 100 && !isDone(); count++)
      await new Promise((resolve) => setTimeout(resolve, 10));
    expect(isDone()).toBeTrue();
  };

  /** The answers come after some work of the browser */
  const requestTo = async (url: string) => {
    for (let count = 0; count < 100; count++) {
      const [found] = http.match(url);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`Nothing was sent to ${url}`);
  };
  const accept = async (url: string, data: unknown) =>
    (await requestTo(url)).flush({ success: true, data });
  const refuse = async (url: string, status: number, code: string) =>
    (await requestTo(url)).flush(
      { success: false, error: { status, code, message: 'Refused' } },
      { status, statusText: 'Refused' },
    );

  async function signIn() {
    TestBed.inject(Session).load();
    await accept('/api/auth/session', ACCOUNT);
    const sync = TestBed.inject(RollCallSync);
    const received: Received[] = [];
    sync.received.subscribe((one) => received.push(one));
    return { sync, received };
  }

  describe('what stays', () => {
    it('keeps the lists of the day, and nothing older', async () => {
      await put(lessonOf('new'));
      await put(lessonOf('old', { day: dayAt(-1) }));
      await kept.clean(ACCOUNT.login, TODAY);
      const left = await kept.lessonsOf(ACCOUNT.login);
      expect(left.map(({ id }) => id)).toEqual(['new']);
    });

    it('keeps a list that was not received, without any name', async () => {
      const waiting = [sendingOf('one')];
      await put(lessonOf('waits', { day: dayAt(-1), waiting }));
      await kept.clean(ACCOUNT.login, TODAY);
      const [left] = await kept.lessonsOf(ACCOUNT.login);
      expect([left.waiting.length, left.content]).toEqual([1, null]);
    });

    it('only forgets the old list of somebody else', async () => {
      const waiting = [sendingOf('one')];
      await put(lessonOf('mine', { day: dayAt(-30), waiting }));
      await put(
        lessonOf('waits', { login: 'bo.petit', day: dayAt(-30), waiting }),
      );
      await put(
        lessonOf('lost', { login: 'bo.petit', day: dayAt(-31), waiting }),
      );
      await kept.clean(ACCOUNT.login, TODAY);
      expect((await kept.lessonsOf(ACCOUNT.login)).length).toBe(1);
      const left = await kept.lessonsOf('bo.petit');
      expect(left.map(({ id }) => id)).toEqual(['waits']);
    });

    it('opens again after the browser has closed the store', async () => {
      await put(lessonOf('one'));
      const base = await kept['open']();
      base!.close();
      expect(await kept.lesson(ACCOUNT.login, 'one')).not.toBeNull();
      expect(await put(lessonOf('two'))).toBeTrue();
    });

    it('says when nothing can be written any more', async () => {
      await put(lessonOf('one'));
      spyOn(IDBObjectStore.prototype, 'put').and.throwError('Full');
      expect(await put(lessonOf('two'))).toBeFalse();
      expect(await kept.canKeep()).toBeFalse();
    });

    it('leaves no name to somebody else', async () => {
      await keepDay();
      await put(lessonOf('done'));
      await put(lessonOf('waits', { waiting: [sendingOf('one')] }));
      await kept.clean('bo.petit', TODAY);
      const left = await kept.lessonsOf(ACCOUNT.login);
      expect(left.map(({ id, content }) => [id, content])).toEqual([
        ['waits', null],
      ]);
      expect(await kept.dayOf(TODAY)).toBeNull();
    });

    it('is nothing on a shared computer', async () => {
      TestBed.inject(SharedComputer).start(true);
      expect(await kept.canKeep()).toBeFalse();
      await put(lessonOf('new'));
      await keepDay();
      TestBed.inject(SharedComputer).stop();
      expect(await kept.lessonsOf(ACCOUNT.login)).toEqual([]);
      expect(await kept.dayOf(TODAY)).toBeNull();
    });

    it('leaves no name after signing out', async () => {
      await keepDay();
      await put(lessonOf('done'));
      TestBed.inject(Session).load();
      await accept('/api/auth/session', ACCOUNT);
      TestBed.inject(Session).signOut().subscribe();
      await accept('/api/auth/logout', { provider: null });
      const left: number[] = [];
      page.open.and.callFake(() => {
        void kept
          .lessonsOf(ACCOUNT.login)
          .then(({ length }) => left.push(length));
      });
      await until(() => left.length > 0);
      expect(page.open).toHaveBeenCalledWith('/connexion');
      expect(left).toEqual([0]);
      expect(await kept.dayOf(TODAY)).toBeNull();
    });
  });

  describe('a correction before the answer', () => {
    const entry = (state: 'present' | 'absent', seen: number) => ({
      ...PRESENT,
      pupilId: 'lea',
      state,
      seen,
    });
    const listOf = (id: string, state: 'present' | 'absent', seen: number) => ({
      id,
      deviceTime: '2027-03-09T09:14:00.000Z',
      pupils: [entry(state, seen)],
    });
    const content = {
      rollCall: null,
      pupils: [{ id: 'lea', attendance: null }],
    } as unknown as RollCall;
    const versionOf = (lesson: KeptLesson) =>
      readHere(lesson)!.pupils[0].attendance!.version;

    it('joins a list that has never left', () => {
      const first = addSending([], listOf('first', 'present', 0));
      const waiting = addSending(first, listOf('second', 'absent', 1));
      expect(waiting).toEqual([
        { body: listOf('second', 'absent', 0), isTried: false },
      ]);
      expect(versionOf(lessonOf('lesson', { content, waiting }))).toBe(1);
    });

    it('follows a list that may have arrived', () => {
      const [first] = addSending([], listOf('first', 'present', 0));
      const tried = { ...first, isTried: true };
      const second = listOf('second', 'absent', 1);
      const waiting = addSending([tried], second);
      expect(waiting).toEqual([tried, { body: second, isTried: false }]);
      expect(versionOf(lessonOf('lesson', { content, waiting }))).toBe(2);
    });
  });

  describe('a note of somebody else', () => {
    const entry = (state: 'present' | 'absent', seen: number) => ({
      ...PRESENT,
      pupilId: 'lea',
      state,
      seen,
    });
    const listOf = (id: string, state: 'present' | 'absent', seen: number) => ({
      body: {
        id,
        deviceTime: new Date().toISOString(),
        pupils: [entry(state, seen)],
      },
      isTried: false,
    });
    const content = {
      lesson: { id: 'lesson', date: TODAY, groups: [], subject: {} },
      rollCall: null,
      pupils: [
        { id: 'lea', firstName: 'Léa', lastName: 'Martin', attendance: null },
      ],
    } as unknown as RollCall;

    it('is never replaced by the correction that follows', async () => {
      const first = { ...listOf('first', 'absent', 0), isTried: true };
      const waiting = [first, listOf('second', 'present', 1)];
      await put(lessonOf('lesson', { content, waiting }));
      const { sync } = await signIn();
      await accept(urlOf('lesson'), { kept: ['lea'], ignored: [] });
      const request = await requestTo(urlOf('lesson'));
      expect(request.request.body.pupils[0].seen).toBe(0);
      const between = await kept.lesson(ACCOUNT.login, 'lesson');
      expect(between!.content!.pupils[0].attendance).toBeNull();
      request.flush({ success: true, data: { kept: ['lea'], ignored: [] } });
      await sync.flush();
    });

    it('is told even when the names are gone', () => {
      const text = describeOutcome({ kept: ['lea', 'nina'], ignored: [] }, []);
      expect(text).toContain('2 élèves');
    });

    it('gives a refused list back to its author', async () => {
      const waiting = [
        { ...listOf('first', 'present', 0), isTried: true },
        listOf('second', 'absent', 1),
      ];
      await put(lessonOf('lesson', { content, waiting }));
      const { sync } = await signIn();
      await refuse(urlOf('lesson'), 422, 'E_ATTENDANCE_INVALID');
      await sync.flush();
      await sync.keep(content);
      const lesson = await kept.lesson(ACCOUNT.login, 'lesson');
      expect(lesson!.refusal).toBe('E_ATTENDANCE_INVALID');
      expect<unknown>(lesson!.draft).toEqual([
        { pupilId: 'lea', noted: { ...PRESENT, state: 'absent' }, seen: 0 },
      ]);
    });
  });

  describe('sending', () => {
    it('asks only once when the device can no longer write', async () => {
      await put(lessonOf('lesson', { waiting: [sendingOf('first')] }));
      spyOn(IDBObjectStore.prototype, 'put').and.throwError('Full');
      const { sync, received } = await signIn();
      await accept(urlOf('lesson'), { kept: [], ignored: [] });
      await until(() => received.length === 1);
      await sync.flush();
      http.expectNone(urlOf('lesson'));
      expect(sync.waiting()).toBe(0);
    });

    it('says that a list comes too late', async () => {
      const waiting = [sendingOf('first')];
      await put(lessonOf('lesson', { day: dayAt(-9), waiting }));
      const { sync, received } = await signIn();
      await refuse(urlOf('lesson'), 404, 'E_LESSON_NOT_FOUND');
      await sync.flush();
      expect(received[0].refusal).toBe('E_ROLL_CALL_TOO_LATE');
    });

    it('tells who made the list', async () => {
      await put(lessonOf('lesson', { waiting: [sendingOf('first')] }));
      const { sync } = await signIn();
      const request = await requestTo(urlOf('lesson'));
      expect(request.request.body.login).toBe(ACCOUNT.login);
      request.flush(
        { success: false, error: { status: 409, code: 'E_OTHER_PERSON' } },
        { status: 409, statusText: 'Refused' },
      );
      await accept('/api/auth/session', { ...ACCOUNT, login: 'bo.petit' });
      await until(() => page.reload.calls.any());
      await sync.flush();
      const [left] = await kept.lessonsOf(ACCOUNT.login);
      expect(left.waiting.length).toBe(1);
    });

    it('goes on with the other lists when one is stuck', async () => {
      await put(lessonOf('a', { waiting: [sendingOf('first')] }));
      await put(lessonOf('b', { waiting: [sendingOf('second')] }));
      const { sync, received } = await signIn();
      await refuse(urlOf('a'), 409, 'E_LESSON_NOT_BEGUN');
      await accept(urlOf('b'), { kept: [], ignored: [] });
      await until(() => received.length > 0 && sync.waiting() === 1);
      expect(received[0].lesson.id).toBe('b');
    });

    it('removes the lists of yesterday from an application left open', async () => {
      await signIn();
      await until(() => TestBed.inject(RollCallSync)['cleanedOn'] === TODAY);
      await put(lessonOf('old', { day: dayAt(-1) }));
      TestBed.inject(RollCallSync)['cleanedOn'] = dayAt(-1);
      document.dispatchEvent(new Event('visibilitychange'));
      await until(() => TestBed.inject(RollCallSync)['cleanedOn'] === TODAY);
      expect(await kept.lessonsOf(ACCOUNT.login)).toEqual([]);
    });

    it('sends what waits, in order, once somebody is signed in', async () => {
      const waiting = [sendingOf('first'), sendingOf('second')];
      await put(lessonOf('lesson', { waiting }));
      const { sync, received } = await signIn();
      for (const id of ['first', 'second']) {
        const request = await requestTo(urlOf('lesson'));
        expect(request.request.body.id).toBe(id);
        expect(received.length).toBe(id === 'first' ? 0 : 1);
        request.flush({ success: true, data: { kept: [], ignored: [] } });
      }
      await sync.flush();
      expect(received.length).toBe(2);
      expect(sync.waiting()).toBe(0);
    });

    it('keeps the same sending when no answer comes', async () => {
      await put(lessonOf('lesson', { waiting: [sendingOf('first')] }));
      const { sync } = await signIn();
      (await requestTo(urlOf('lesson'))).error(new ProgressEvent('error'));
      const again = sync.flush();
      const request = await requestTo(urlOf('lesson'));
      expect(request.request.body.id).toBe('first');
      request.error(new ProgressEvent('error'));
      await again;
      expect(sync.waiting()).toBe(1);
      const lesson = await kept.lesson(ACCOUNT.login, 'lesson');
      expect(lesson!.waiting[0].isTried).toBeTrue();
    });

    it('never sends the list of somebody else', async () => {
      const waiting = [sendingOf('first')];
      await put(lessonOf('lesson', { login: 'bo.petit', waiting }));
      const { sync } = await signIn();
      await sync.flush();
      http.expectNone(urlOf('lesson'));
      expect(sync.waiting()).toBe(0);
      const [left] = await kept.lessonsOf('bo.petit');
      expect(left.waiting.length).toBe(1);
    });

    it('tells a refusal, and does not try again', async () => {
      await put(lessonOf('lesson', { waiting: [sendingOf('first')] }));
      const { sync, received } = await signIn();
      await refuse(urlOf('lesson'), 409, 'E_LESSON_CANCELLED');
      await sync.flush();
      expect(received[0].refusal).toBe('E_LESSON_CANCELLED');
      const lesson = await kept.lesson(ACCOUNT.login, 'lesson');
      expect(lesson!.refusal).toBe('E_LESSON_CANCELLED');
      expect(lesson!.waiting).toEqual([]);
      http.expectNone(urlOf('lesson'));
    });

    it('keeps the list when the session is over', async () => {
      await put(lessonOf('lesson', { waiting: [sendingOf('first')] }));
      const { sync } = await signIn();
      await refuse(urlOf('lesson'), 401, 'E_SIGNED_OUT');
      await sync.flush();
      await kept.clean(null, TODAY);
      const [left] = await kept.lessonsOf(ACCOUNT.login);
      expect([left.waiting.length, left.content]).toEqual([1, null]);
    });

    it('does not replace a list that waits', async () => {
      const waiting = [sendingOf('first')];
      await put(lessonOf('lesson', { waiting }));
      const { sync } = await signIn();
      (await requestTo(urlOf('lesson'))).error(new ProgressEvent('error'));
      const lesson = { id: 'lesson', date: TODAY, groups: [], subject: {} };
      const answer = { lesson, pupils: [] } as unknown as RollCall;
      await sync.keep(answer);
      const left = await kept.lesson(ACCOUNT.login, 'lesson');
      expect(left!.waiting.length).toBe(1);
      expect(left!.content!.pupils.length).toBe(1);
    });
  });

  describe('a start without the server', () => {
    const cut = async () =>
      (await requestTo('/api/auth/session')).error(new ProgressEvent('error'));
    const stateOf = async (wanted: string) => {
      const session = TestBed.inject(Session);
      for (let count = 0; count < 100 && session.state() !== wanted; count++)
        await new Promise((resolve) => setTimeout(resolve, 10));
      return session;
    };

    it('only opens the roll calls of the day', async () => {
      await keepDay();
      TestBed.inject(Session).load();
      await cut();
      const session = await stateOf('ready');
      expect(session.isOffline()).toBeTrue();
      expect(session.account()!.actions).toEqual(['attendance.call']);
    });

    it('opens nothing the next day', async () => {
      await keepDay(dayAt(-1));
      await put(lessonOf('old', { day: dayAt(-1) }));
      TestBed.inject(Session).load();
      await cut();
      const session = await stateOf('unavailable');
      expect(session.state()).toBe('unavailable');
      expect(session.account()).toBeNull();
      expect(await kept.lessonsOf(ACCOUNT.login)).toEqual([]);
    });

    it('gives the rights back once the server answers', async () => {
      await keepDay();
      TestBed.inject(Session).load();
      await cut();
      const session = await stateOf('ready');
      const done = session.reconnect();
      await accept('/api/auth/session', ACCOUNT);
      await done;
      expect(session.isOffline()).toBeFalse();
      expect(session.account()!.actions).toContain('timetable.view');
    });

    it('starts again when somebody else is signed in', async () => {
      await keepDay();
      TestBed.inject(Session).load();
      await cut();
      const session = await stateOf('ready');
      const done = session.reconnect();
      await accept('/api/auth/session', { ...ACCOUNT, login: 'bo.petit' });
      await done;
      expect(page.reload).toHaveBeenCalled();
    });
  });
});
