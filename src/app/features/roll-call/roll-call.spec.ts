import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { KeptRollCalls } from '@core/kept-roll-calls';
import { RollCall } from '@core/roll-call-content';
import { Session } from '@core/session';
import { PageLayout } from '@shared/page-layout';

import { RollCallPage } from './roll-call';

const LOGIN = 'ada.martin';
const ACCOUNT = {
  step: 'done',
  login: LOGIN,
  firstName: 'Ada',
  lastName: 'Martin',
  roles: ['teacher'],
  actions: ['timetable.view'],
};
const TODAY = new Date().toLocaleDateString('sv');
const TOMORROW = new Date(Date.now() + 86_400_000);
const URL = '/api/occurrences/lesson/roll-call';

type Attendance = RollCall['pupils'][number]['attendance'];

const contentOf = (attendance: Attendance = null) =>
  ({
    lesson: {
      id: 'lesson',
      date: TODAY,
      startMinute: 0,
      endMinute: 1440,
      isCancelled: false,
      groups: [{ id: 'b', name: '2de B' }],
      rooms: [],
      subject: { id: 'maths', name: 'Maths' },
      replacedTeachers: [],
    },
    rollCall: null,
    canWrite: true,
    isWhole: true,
    pupils: [
      {
        id: 'lea',
        firstName: 'Léa',
        lastName: 'Martin',
        isRelative: false,
        absentSince: null,
        joinedOn: null,
        attendance,
      },
    ],
  }) as unknown as RollCall;

const LATE: Attendance = {
  state: 'late',
  lateMinutes: 20,
  exit: null,
  version: 1,
  isFromSchool: true,
};

describe('Roll call page', () => {
  let http: HttpTestingController;
  let kept: KeptRollCalls;
  let fixture: ComponentFixture<RollCallPage>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    TestBed.overrideComponent(PageLayout, {
      set: { template: '<ng-content />', imports: [] },
    });
    http = TestBed.inject(HttpTestingController);
    kept = TestBed.inject(KeptRollCalls);
    TestBed.inject(Session).load();
    http.expectOne('/api/auth/session').flush({ success: true, data: ACCOUNT });
  });

  afterEach(async () => {
    fixture.destroy();
    await kept.change(LOGIN, 'lesson', () => null);
    localStorage.clear();
  });

  const until = async (isDone: () => boolean | Promise<boolean>) => {
    for (let count = 0; count < 100; count++) {
      fixture.detectChanges();
      if (await isDone()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    fail('It never happened');
  };
  const nextReading = async () => {
    let found = http.match(URL);
    await until(() => {
      if (!found.length) found = http.match(URL);
      return found.length > 0;
    });
    return found[0];
  };
  const answer = async (content: RollCall) =>
    (await nextReading()).flush({ success: true, data: content });
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const choice = (name: string) =>
    [
      ...(
        fixture.nativeElement as HTMLElement
      ).querySelectorAll<HTMLLabelElement>('ae-roll-call-row label'),
    ].find((label) => label.textContent?.includes(name))!;
  const buttonNamed = (name: string) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find(
      (one) => one.textContent?.includes(name),
    )!;
  const isChosen = (name: string) =>
    choice(name)?.querySelector('input')?.checked ??
    (choice(name)?.control as HTMLInputElement | null)?.checked ??
    false;
  const comeBack = () => document.dispatchEvent(new Event('visibilitychange'));

  async function open(content = contentOf()) {
    fixture = TestBed.createComponent(RollCallPage);
    fixture.componentRef.setInput('id', 'lesson');
    await answer(content);
    await until(() => !!choice('Absent'));
  }

  const draftIsKept = (count: number) =>
    until(async () => {
      const lesson = await kept.lesson(LOGIN, 'lesson');
      return lesson?.draft.length === count;
    });

  it('keeps what is noted while the list is being read again', async () => {
    await open();
    comeBack();
    const reading = await nextReading();
    choice('Absent').click();
    await draftIsKept(1);
    reading.error(new ProgressEvent('error'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    fixture.detectChanges();
    expect(isChosen('Absent')).toBeTrue();
    await draftIsKept(1);
  });

  it('does not put an old note over a newer one of the school life', async () => {
    await open();
    choice('Absent').click();
    await draftIsKept(1);
    fixture.destroy();
    await open(contentOf(LATE));
    expect(isChosen('Absent')).toBeFalse();
    expect(isChosen('Retard')).toBeTrue();
  });

  it('takes back what was noted when nobody has changed it', async () => {
    await open();
    choice('Absent').click();
    await draftIsKept(1);
    fixture.destroy();
    await open();
    expect(isChosen('Absent')).toBeTrue();
  });

  it('tells who sends a list that cannot be kept', async () => {
    await open();
    spyOn(IDBObjectStore.prototype, 'put').and.throwError('Full');
    buttonNamed('Terminer').click();
    const { request } = await nextReading();
    expect(request.method).toBe('PUT');
    expect(request.body.login).toBe(LOGIN);
  });

  it('gives way to a note that comes during a correction', async () => {
    const present = {
      pupilId: 'lea',
      state: 'present' as const,
      lateMinutes: null,
      exit: null,
      seen: 0,
    };
    await kept.change(LOGIN, 'lesson', () => ({
      login: LOGIN,
      id: 'lesson',
      day: TODAY,
      title: '2de B, Maths',
      author: { id: LOGIN, firstName: 'Ada', lastName: 'Martin' },
      content: contentOf(),
      draft: [],
      isCorrecting: false,
      waiting: [
        {
          body: {
            id: 'first',
            deviceTime: new Date().toISOString(),
            pupils: [present],
          },
          isTried: true,
        },
      ],
      refusal: null,
    }));
    fixture = TestBed.createComponent(RollCallPage);
    fixture.componentRef.setInput('id', 'lesson');
    const sending = await nextReading();
    expect(sending.request.method).toBe('PUT');
    await until(() => !!buttonNamed('Corriger'));
    buttonNamed('Corriger').click();
    await until(() => !!choice('Absent'));
    choice('Absent').click();
    await draftIsKept(1);
    sending.flush({ success: true, data: { kept: ['lea'], ignored: [] } });
    const { rollCall: _none, ...noted } = contentOf(LATE);
    const rollCall = {
      isFinished: true,
      finishedAt: new Date().toISOString(),
      finishedBy: null,
      updatedAt: new Date().toISOString(),
    };
    await answer({ ...noted, rollCall } as RollCall);
    await until(() => isChosen('Retard'));
    await draftIsKept(0);
    expect(buttonNamed('Enregistrer').disabled).toBeTrue();
  });

  it('closes the list of yesterday', async () => {
    await open();
    choice('Absent').click();
    await draftIsKept(1);
    jasmine.clock().install().mockDate(TOMORROW);
    comeBack();
    jasmine.clock().uninstall();
    (await nextReading()).flush(
      { success: false, error: { status: 404, code: 'E_LESSON_NOT_FOUND' } },
      { status: 404, statusText: 'Refused' },
    );
    await until(() => text().includes('Ce cours n’existe plus'));
    expect(choice('Absent')).toBeUndefined();
  });

  it('sends nothing for a list of yesterday', async () => {
    await open();
    jasmine.clock().install().mockDate(TOMORROW);
    buttonNamed('Terminer').click();
    jasmine.clock().uninstall();
    const { request } = await nextReading();
    expect(request.method).toBe('GET');
  });
});
