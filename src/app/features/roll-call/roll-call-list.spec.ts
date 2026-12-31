import {
  describeOutcome,
  Noted,
  PRESENT,
  Pupil,
  receiveHere,
  RollCall,
} from '@core/roll-call-content';
import {
  arrange,
  checkDelays,
  countPupils,
  describeExit,
  doubtful,
  Draft,
  entriesOf,
  hintOf,
  lateNow,
  lessonsAround,
  LessonToCall,
  noteDown,
  openAt,
  summarize,
} from './roll-call-list';

const plain = (text: string | undefined) => text?.replaceAll('\u00a0', ' ');

const pupil = (id: string, more: Partial<Pupil> = {}): Pupil => ({
  id,
  firstName: id,
  lastName: 'Martin',
  joinedOn: null,
  absentSince: null,
  isAnnounced: false,
  arrivesAt: null,
  leavesAt: null,
  expected: null,
  isRelative: false,
  exemption: null,
  attendance: null,
  ...more,
});

const known = (
  more: Partial<NonNullable<Pupil['attendance']>> = {},
): Pupil['attendance'] => ({
  ...PRESENT,
  version: 1,
  isFromSchool: false,
  ...more,
});

const lesson: RollCall['lesson'] = {
  id: 'lesson',
  date: '2027-03-09',
  startMinute: 605,
  endMinute: 660,
  isCancelled: false,
  hasOtherTeachers: false,
  hasOtherRooms: false,
  isRoomOpen: false,
  roomType: null,
  planned: null,
  subject: {
    id: 's',
    name: 'Anglais',
    shortName: 'ANG',
    colour: 2,
    isGeneric: false,
  },
  groups: [{ id: 'g', kind: 'class', name: '2de B' }],
  teachers: [],
  replacedTeachers: [],
  rooms: [{ id: 'r', name: 'B204' }],
  isRoomPending: false,
  isExtra: false,
  title: null,
  note: null,
  isReplaced: false,
  isAway: false,
};

const rollCall = (pupils: Pupil[], isFinished = false): RollCall => ({
  lesson,
  rollCall: isFinished
    ? {
        isFinished,
        finishedAt: '2027-03-09T09:14:00.000Z',
        finishedBy: null,
        updatedAt: '2027-03-09T09:14:00.000Z',
      }
    : null,
  canWrite: true,
  isWhole: true,
  pupils,
});

const NONE: Draft = new Map();
const ABSENT: Noted = { ...PRESENT, state: 'absent' };
const idsOf = (pupils: Pupil[]) => pupils.map(({ id }) => id);

describe('List of a roll call', () => {
  it('shows first the pupils to check, then the others', () => {
    const all = [
      pupil('Ada'),
      pupil('Bo', { absentSince: 535 }),
      pupil('Cy', { attendance: known({ state: 'late', isFromSchool: true }) }),
      pupil('Di', { isRelative: true }),
    ];
    const { sections, relatives } = arrange(rollCall(all));
    expect(
      sections.map(({ heading, pupils }) => [heading, ...idsOf(pupils)]),
    ).toEqual([
      ['À vérifier d’abord', 'Bo', 'Cy'],
      ['Les autres élèves', 'Ada'],
    ]);
    expect(idsOf(relatives)).toEqual(['Di']);
  });

  it('shows first what was noted, once it is finished', () => {
    const all = [
      pupil('Ada', { attendance: known(), absentSince: 535 }),
      pupil('Bo', { attendance: known({ state: 'absent' }) }),
      pupil('Cy'),
    ];
    const { sections } = arrange(rollCall(all, true));
    expect(sections.map(({ pupils }) => idsOf(pupils))).toEqual([
      ['Cy'],
      ['Bo'],
      ['Ada'],
    ]);
  });

  it('does not expect somebody exempted, unless they come all the same', () => {
    const content = rollCall([
      pupil('Ada', { exemption: { mustAttend: false } }),
      pupil('Bo', { exemption: { mustAttend: true } }),
    ]);
    const states = entriesOf(content, new Map()).map(({ state }) => state);
    expect(states).toEqual(['exempted', 'present']);
    expect(countPupils(content, new Map())).toEqual(
      jasmine.objectContaining({ exempted: 1, present: 1 }),
    );
    const [ada] = content.pupils;
    const draft = noteDown(new Map(), ada, PRESENT);
    expect(entriesOf(content, draft)[0].state).toBe('present');
  });

  it('says in a few words what to know of a pupil', () => {
    const say = (more: Partial<Pupil>, isFinished = false) =>
      plain(hintOf(pupil('Ada', more), isFinished));
    expect(say({})).toBeUndefined();
    expect(say({ absentSince: 535 })).toBe('Manquait au cours de 8 h 55');
    expect(say({ isAnnounced: true, arrivesAt: 500 })).toMatch(
      /^Arrivée prévue à 8\sh\s20$/,
    );
    expect(say({ isAnnounced: true, leavesAt: 900 })).toMatch(/^Départ prévu/);
    expect(say({ absentSince: 535, isAnnounced: true })).toBe(
      'Absence annoncée',
    );
    expect(say({ exemption: { mustAttend: true } })).toBe(
      'Dispense : vient quand même en cours',
    );
    expect(say({ joinedOn: '2027-03-01' })).toBe(
      'Dans la classe depuis le 1er mars',
    );
    expect(
      say({ attendance: known({ state: 'late', isFromSchool: true }) }),
    ).toBe('Retard noté par la vie scolaire');
    expect(say({}, true)).toBe('Pas encore dans l’appel');
  });

  it('sends everybody the first time, but not one’s own family', () => {
    const all = [pupil('Ada'), pupil('Bo'), pupil('Di', { isRelative: true })];
    const draft = noteDown(NONE, all[1], ABSENT);
    expect(entriesOf(rollCall(all), draft)).toEqual([
      { pupilId: 'Ada', ...PRESENT, seen: 0 },
      { pupilId: 'Bo', ...ABSENT, seen: 0 },
    ]);
  });

  it('only sends what changes in a correction, with the version seen', () => {
    const all = [
      pupil('Ada', { attendance: known({ version: 3 }) }),
      pupil('Bo', { attendance: known() }),
      pupil('Cy'),
    ];
    const draft = noteDown(NONE, all[0], ABSENT);
    expect(entriesOf(rollCall(all, true), draft)).toEqual([
      { pupilId: 'Ada', ...ABSENT, seen: 3 },
      { pupilId: 'Cy', ...PRESENT, seen: 0 },
    ]);
  });

  it('forgets a change that comes back to what is known', () => {
    const ada = pupil('Ada', { attendance: known({ state: 'absent' }) });
    const changed = noteDown(NONE, ada, PRESENT);
    expect(changed.size).toBe(1);
    expect(noteDown(changed, ada, ABSENT).size).toBe(0);
  });

  it('counts the pupils who are in the room', () => {
    const exit = { to: 'infirmary', minute: 620, returnMinute: null } as const;
    const all = ['Ada', 'Bo', 'Cy', 'Di', 'Ed'].map((id) => pupil(id));
    const draft: Draft = new Map([
      ['Ada', ABSENT],
      ['Bo', { state: 'late', lateMinutes: 8, exit: null }],
      ['Cy', { ...PRESENT, exit }],
      ['Di', { ...PRESENT, exit: { ...exit, returnMinute: 630 } }],
    ]);
    const counts = countPupils(rollCall(all), draft);
    expect(counts.present).toBe(3);
    expect(plain(summarize(counts))).toBe('1 absent, 1 retard, 1 sorti');
    expect(summarize(countPupils(rollCall(all), NONE))).toBe(
      'Aucun absent, aucun retard',
    );
  });

  it('never counts as present somebody whom nobody has called', () => {
    const all = [pupil('Ada', { attendance: known() }), pupil('Bo')];
    const counts = countPupils(rollCall(all, true), NONE);
    expect([counts.present, counts.unknown]).toEqual([1, 1]);
  });

  it('asks about those who missed the lesson before', () => {
    expect(
      idsOf(doubtful(rollCall([pupil('Cléo', { isAnnounced: true })]), NONE)),
    ).toEqual(['Cléo']);
    const all = [pupil('Ada', { absentSince: 535 }), pupil('Bo')];
    expect(idsOf(doubtful(rollCall(all), NONE))).toEqual(['Ada']);
    const draft = noteDown(NONE, all[0], ABSENT);
    expect(doubtful(rollCall(all), draft)).toEqual([]);
    expect(doubtful(rollCall(all, true), NONE)).toEqual([]);
  });

  it('ticks what was announced, until the person says something else', () => {
    const late: Noted = { state: 'late', lateMinutes: 20, exit: null };
    const all = [
      pupil('Ada', { isAnnounced: true, expected: ABSENT }),
      pupil('Bo', { isAnnounced: true, arrivesAt: 625, expected: late }),
      pupil('Cy'),
    ];
    const states = (draft: Draft) =>
      entriesOf(rollCall(all), draft).map(({ state }) => state);
    expect(states(NONE)).toEqual(['absent', 'late', 'present']);
    expect(doubtful(rollCall(all), NONE)).toEqual([]);
    const draft = noteDown(NONE, all[0], PRESENT);
    expect(states(draft)).toEqual(['present', 'late', 'present']);
    expect(idsOf(doubtful(rollCall(all), draft))).toEqual(['Ada']);
  });

  it('keeps a delay within the lesson', () => {
    expect(lateNow(lesson, 613).lateMinutes).toBe(8);
    expect(lateNow(lesson, 604).lateMinutes).toBe(1);
    expect(lateNow(lesson, 700).lateMinutes).toBe(55);
    const all = [pupil('Ada')];
    const say = (lateMinutes: number | null) =>
      checkDelays(
        rollCall(all),
        new Map([['Ada', { state: 'late', lateMinutes, exit: null }]]),
      );
    expect(say(8)).toBe('');
    expect(say(null)).toContain('de 1 à 55 minutes');
    expect(say(56)).toContain('Ada Martin');
    expect(say(1.5)).not.toBe('');
  });

  it('describes an exit and a return', () => {
    const exit = { to: 'infirmary', minute: 620, returnMinute: null } as const;
    expect(plain(describeExit(exit))).toBe('Infirmerie depuis 10 h 20');
    expect(plain(describeExit({ ...exit, returnMinute: 640 }))).toBe(
      'Infirmerie, de 10 h 20 à 10 h 40',
    );
  });

  it('says whose note was kept', () => {
    const all = [pupil('Ada'), pupil('Bo')];
    expect(describeOutcome({ kept: [], ignored: [] }, all)).toBe('');
    expect(describeOutcome({ kept: ['Bo'], ignored: [] }, all)).toContain(
      'a noté Bo Martin pendant votre appel',
    );
  });

  describe('without a network', () => {
    const author = { id: 'me', firstName: 'Zoé', lastName: 'Roy' };
    const send = (content: RollCall, draft: Draft) => ({
      id: 'sending',
      deviceTime: '2027-03-09T09:14:00.000Z',
      pupils: entriesOf(content, draft),
    });

    it('goes on as if the server had answered', () => {
      const all = [
        pupil('Ada'),
        pupil('Bo'),
        pupil('Di', { isRelative: true }),
      ];
      const content = rollCall(all);
      const draft = noteDown(NONE, all[1], ABSENT);
      const next = receiveHere(content, send(content, draft), author);
      expect(next.rollCall).toEqual({
        isFinished: true,
        finishedAt: '2027-03-09T09:14:00.000Z',
        finishedBy: author,
        updatedAt: '2027-03-09T09:14:00.000Z',
      });
      const states = next.pupils.map(({ attendance }) => attendance?.state);
      expect(states).toEqual(['present', 'absent', undefined]);
      expect(entriesOf(next, NONE)).toEqual([]);
    });

    it('gives a correction the version of the list before it', () => {
      const all = [
        pupil('Ada'),
        pupil('Bo', { attendance: known({ version: 2, state: 'late' }) }),
        pupil('Cy', { attendance: known({ version: 4 }) }),
      ];
      const content = rollCall(all);
      const first = noteDown(NONE, all[1], ABSENT);
      const next = receiveHere(content, send(content, first), author);
      const versions = next.pupils.map(({ attendance }) => attendance!.version);
      expect(versions).toEqual([1, 3, 4]);
      const correction = noteDown(NONE, next.pupils[0], ABSENT);
      expect(entriesOf(next, correction)).toEqual([
        { pupilId: 'Ada', ...ABSENT, seen: 1 },
      ]);
    });

    it('opens a list read before the lesson at its hour only', () => {
      const content = { ...rollCall([]), canWrite: false };
      const at = (minute: number, day = lesson.date) =>
        openAt(content, { day, minute }).canWrite;
      expect([at(604), at(605), at(700)]).toEqual([false, true, true]);
      expect(at(605, '2027-03-10')).toBeFalse();
    });
  });

  it('finds the lesson being given, and the one after', () => {
    const at = (
      id: string,
      startMinute: number,
      more: Partial<LessonToCall> = {},
    ): LessonToCall => ({
      ...lesson,
      id,
      startMinute,
      endMinute: startMinute + 55,
      rollCall: null,
      ...more,
    });
    const lessons = [at('c', 780), at('a', 480), at('b', 605)];
    const around = (minute: number, given = lessons) =>
      lessonsAround(
        { day: '2027-03-09', lessons: given },
        { day: '2027-03-09', minute },
      );
    expect(around(610).current?.id).toBe('b');
    expect(around(610).next?.id).toBe('c');
    expect(around(610).missing.map(({ id }) => id)).toEqual(['a']);
    expect(around(700).current).toBeUndefined();
    const off = [at('b', 605, { isCancelled: true })];
    expect(around(610, off).current).toBeUndefined();
    expect(around(610, off).cancelled?.id).toBe('b');
  });
});
