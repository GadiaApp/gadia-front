import { copyLessons, stateOfCourse, usualSplits } from './lesson-plan';
import { DraftCourse, Lesson } from './draft-texts';

const lesson = (more: Partial<Lesson>) =>
  ({
    slotCount: 1,
    countedMinutes: 60,
    weeks: 'all',
    roomTypeId: null,
    needsRoom: true,
    isRoomPending: false,
    canCrossRecess: false,
    ...more,
  }) as Lesson;
const course = (weeklyMinutes: number | null, teachers = [{}]) =>
  ({ weeklyMinutes, teachers }) as DraftCourse;

describe('The lessons of a course once the hours are cut', () => {
  const splitsOf = (minutes: number) => usualSplits(minutes, 60, 2);

  it('can last an hour and a half', () => {
    const labels = splitsOf(180).map(({ label }) => label);
    expect(labels).toEqual(['3 × 1 h', '1 × 1 h + 1 × 2 h', '2 × 1 h 30']);
    expect(splitsOf(150).map(({ label }) => label)).toEqual([
      '1 × 1 h + 1 × 1 h 30',
    ]);
    expect(splitsOf(90)[0].lessons).toEqual([
      { count: 1, slotCount: 3, countedMinutes: 90, weeks: 'all' },
    ]);
  });
});

describe('The lessons of a course', () => {
  it('can be shared in the usual ways', () => {
    const labels = (minutes: number | null) =>
      usualSplits(minutes, 60).map(({ label }) => label);
    expect(labels(240)).toEqual(['4 × 1 h', '2 × 1 h + 1 × 2 h', '2 × 2 h']);
    expect(labels(180)).toEqual(['3 × 1 h', '1 × 1 h + 1 × 2 h']);
    expect(labels(60)).toEqual(['1 × 1 h']);
    expect(labels(90)).toEqual([]);
    expect(labels(90)).toEqual([]);
    expect(labels(null)).toEqual([]);
  });

  it('tell what a course still needs', () => {
    const half = [lesson({}), lesson({ weeks: 'either' })];
    expect(stateOfCourse(course(90), half)).toBe('ready');
    expect(stateOfCourse(course(120), half)).toBe('left');
    expect(stateOfCourse(course(60), half)).toBe('over');
    expect(stateOfCourse(course(null), half)).toBe('duration');
    expect(stateOfCourse(course(90, []), half)).toBe('teacher');
  });

  it('are counted before they are copied', () => {
    const copied = copyLessons([
      lesson({}),
      lesson({ slotCount: 2, countedMinutes: 120 }),
      lesson({}),
      lesson({ roomTypeId: 'lab' }),
      lesson({ needsRoom: false }),
      lesson({ slotCount: 2, countedMinutes: 120, canCrossRecess: true }),
    ]);
    expect(copied.map(({ count, slotCount }) => [count, slotCount])).toEqual([
      [2, 1],
      [1, 2],
      [1, 1],
      [1, 1],
      [1, 2],
    ]);
    expect(copied[3].needsRoom).toBeFalse();
    expect(copied[4].canCrossRecess).toBeTrue();
  });
});
