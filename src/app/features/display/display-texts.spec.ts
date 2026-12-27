import {
  absencesOf,
  boardOf,
  changeRowsOf,
  classroomOf,
  describeMoment,
  schoolTime,
} from './display-texts';
import { describeDoor } from './door-state';
import { listShownPages, headerLines } from './shown-pages';
import { CONTENT, lesson, message, NOW } from './testing';

const TODAY = '2027-03-09';
const plain = (text?: string) => text?.replace(/\u00a0/g, ' ');

describe('Texts of a display', () => {
  it('give the hour of the school, whatever the device thinks', () => {
    expect(schoolTime(NOW, 'Europe/Paris')).toEqual({
      day: TODAY,
      minute: 598,
    });
    const summer = Date.parse('2027-06-09T22:30:00Z');
    expect(schoolTime(summer, 'Europe/Paris')).toEqual({
      day: '2027-06-10',
      minute: 30,
    });
  });

  it('never write the name of a hidden group', () => {
    expect(classroomOf([null, '2de B', null])).toBe('Groupe, 2de B');
  });

  it('say when the lessons start again', () => {
    const next = (kind: 'over' | 'holidays', day: string) =>
      plain(
        describeMoment({ kind, name: null, next: { day, minute: 480 } }, TODAY)
          .next,
      );
    expect(next('over', '2027-03-10')).toMatch(/^Demain, début à 8 h/);
    expect(next('over', '2027-03-15')).toMatch(/^Reprise lundi 15 mars à 8 h/);
    expect(next('holidays', '2027-04-26')).toMatch(/^lundi 26 avril à 8 h/);
  });

  it('keep the lesson that takes place before a cancelled one', () => {
    const hours = [{ startMinute: 600, endMinute: 655 }];
    const rooms = [{ id: 'r', name: 'B201' }];
    const { left: _left, ...base } = lesson({ isCancelled: true });
    const cancelled = { ...base, roomId: 'r' };
    const board = (lessons: (typeof cancelled)[]) =>
      boardOf({ id: 'n', kind: 'room_lessons', hours, rooms, lessons })[0]
        .lessons[0];
    expect(board([])).toBeNull();
    expect(board([cancelled])?.cancelled).toBeTrue();
    const real = { ...cancelled, isCancelled: false, subject: 'Anglais' };
    expect(board([cancelled, real])?.subject).toBe('Anglais');
  });

  it('show a move at its usual hour, with the new one', () => {
    const { left: _left, ...base } = lesson({ startMinute: 960 });
    const change = {
      ...base,
      change: 'moved' as const,
      rooms: ['A106'],
      movedOn: TODAY,
      usualStartMinute: 905,
      changedAt: '2027-03-09T08:50:00Z',
    };
    const rows = (movedOn: string) =>
      changeRowsOf(
        {
          id: 'n',
          kind: 'day_changes',
          hasLessonsLeft: true,
          changes: [{ ...change, movedOn }],
        },
        NOW,
        TODAY,
      )[0];
    expect(plain(rows(TODAY).time)).toBe('15 h 05');
    expect(plain(rows(TODAY).text)).toMatch(/^Déplacé à 16 h/);
    expect(plain(rows('2027-03-11').text)).toMatch(/^Déplacé au 11 mars, 16 h/);
    expect(rows(TODAY).fresh).toBeTrue();
  });

  it('say when a teacher is away, for a day or a week', () => {
    const absence = {
      id: 'a',
      firstName: 'Marc',
      lastName: 'Lemoine',
      startsOn: '2027-03-08',
      startMinute: 780,
      endsOn: '2027-03-10',
      endMinute: 720,
    };
    const text = (values: object, span: 'today' | 'week' = 'today') =>
      plain(
        absencesOf(
          {
            id: 'n',
            kind: 'absent_teachers',
            span,
            absences: [{ ...absence, ...values }],
          },
          TODAY,
        )[0].text,
      );
    expect(text({})).toBe('Toute la journée');
    expect(text({ startsOn: TODAY })).toMatch(/^De 13 h.*|À partir de 13 h/);
    expect(text({}, 'week')).toBe('Du lundi 8 mars au mercredi 10 mars');
  });
});

describe('Door of a room', () => {
  const door = (lessons: ReturnType<typeof lesson>[], minute = 610) =>
    describeDoor({ room: 'B204', lessons }, null, minute);

  it('shows the lesson, then the next one that takes place here', () => {
    const cancelled = lesson({ startMinute: 660, isCancelled: true });
    const after = lesson({ startMinute: 780, subject: 'Anglais' });
    const { state, next, rest } = door([lesson(), cancelled, after]);
    expect(state.kind).toBe('lesson');
    expect(next?.subject).toBe('Anglais');
    expect(rest.map(({ change }) => change)).toEqual(['cancelled']);
  });

  it('sends the pupils to the new room', () => {
    const left = { rooms: ['A105'], movedOn: null, startMinute: 600 };
    const { state } = door([lesson({ left })]);
    expect(state).toEqual(
      jasmine.objectContaining({ kind: 'moved', room: 'A105' }),
    );
  });

  it('is free until the next lesson, or for the rest of the day', () => {
    const { state } = door([lesson({ startMinute: 660 })]);
    expect(state).toEqual({ kind: 'free', until: jasmine.any(String) });
    expect(door([lesson({ isCancelled: true })]).state).toEqual({
      kind: 'free',
    });
  });
});

describe('Pages of a display', () => {
  const lessons = {
    id: 'p2',
    layout: 'one' as const,
    seconds: 10,
    panels: [
      {
        id: 'n2',
        kind: 'room_lessons' as const,
        hours: [{ startMinute: 600, endMinute: 655 }],
        rooms: Array.from({ length: 15 }, (_, index) => ({
          id: String(index),
          name: `B${index}`,
        })),
        lessons: [],
      },
    ],
  };
  const content = { ...CONTENT, pages: [...CONTENT.pages, lessons] };
  const fresh = { now: NOW, isOld: false };

  it('leave enough time for a long list', () => {
    const [, page] = listShownPages(content, fresh);
    expect(page.seconds).toBe(30);
  });

  it('drop the lessons when the network is cut for too long', () => {
    const old = { now: NOW, isOld: true };
    expect(listShownPages(content, old).map(({ id }) => id)).toEqual(['p1']);
    const [alone] = listShownPages({ ...content, pages: [lessons] }, old);
    expect(alone.panels).toEqual([
      { id: 'n2', kind: 'old', former: 'room_lessons' },
    ]);
  });

  it('end the messages at their hour, even without the network', () => {
    const past = message('1', 'Texte', '2027-03-09T08:00:00Z');
    const messages = {
      header: [past, message('2')],
      page: [past, message('3')],
      urgent: null,
    };
    const shown = { ...CONTENT, messages };
    expect(headerLines(shown, NOW)).toEqual(['Titre 2 : Texte']);
    expect(listShownPages(shown, fresh).map(({ id }) => id)).toEqual([
      'p1',
      'message 3',
    ]);
  });

  it('give their own page to the long messages of a still display', () => {
    const messages = {
      header: [message('1', 'a'.repeat(200))],
      page: [],
      urgent: null,
    };
    const still = { ...CONTENT, messages };
    const moving = { ...still, display: { ...still.display, isStill: false } };
    expect(headerLines(still, NOW)).toEqual([]);
    expect(listShownPages(still, fresh).length).toBe(2);
    expect(headerLines(moving, NOW).length).toBe(1);
    expect(listShownPages(moving, fresh).length).toBe(1);
  });
});
