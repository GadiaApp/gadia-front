import {
  groupLimits,
  LimitRow,
  readValue,
  sayException,
  sayGap,
  sayLimit,
  SubjectLimit,
  writeValue,
} from './rule-texts';

const plainSpaces = (text: string) => text.replaceAll('\u00a0', ' ');
const NAMES: Record<string, string> = {
  m: 'Mathématiques',
  f: 'Français',
  b: '2de B',
};
const nameOf = (id: string) => NAMES[id];
const limit = (kind: LimitRow['kind'], value: number | null): LimitRow => ({
  audience: 'teacher',
  teacherId: 't',
  groupId: null,
  kind,
  value,
  isRequired: true,
});
const perDay = (
  subjectId: string,
  more: Partial<SubjectLimit> = {},
): SubjectLimit => ({
  subjectId,
  groupId: null,
  dayLessons: 1,
  dayMinutes: null,
  isRequired: false,
  ...more,
});

describe('The words of the constraints', () => {
  it('writes and reads the values of the fields', () => {
    expect(writeValue('hours', 330)).toBe('5.5');
    expect(writeValue('time', 535)).toBe('08:55');
    expect(writeValue('half_days', 0)).toBe('0');
    expect(writeValue('hours', null)).toBe('');
    expect(readValue('hours', '5,5')).toBe(330);
    expect(readValue('time', '08:55')).toBe(535);
    expect(readValue('half_days', '2')).toBe(2);
    expect(readValue('half_days', ' ')).toBeNull();
    for (const [unit, text] of [
      ['hours', '0'],
      ['hours', '25'],
      ['hours', 'x'],
      ['half_days', '1.5'],
      ['half_days', '-1'],
    ] as const)
      expect(readValue(unit, text)).toBeUndefined();
  });

  it('says the exceptions of somebody', () => {
    const hours = {
      weekday: 1,
      startMinute: 480,
      endMinute: 535,
      weeks: 'all' as const,
      isRequired: true,
    };
    const limits = [limit('first_start', 535), limit('day_minutes', 300)];
    expect(plainSpaces(sayException([hours, hours], limits))).toBe(
      '2 indisponibilités, 5 h par jour au plus, pas avant 8 h 55',
    );
    expect(plainSpaces(sayException([], [limit('free_half_days', 1)]))).toBe(
      '1 demi-journée libre au moins',
    );
    expect(sayLimit(limit('day_span', null))).toBe(
      'présence par jour sans limite',
    );
  });

  it('puts the subjects with the same limit on one line', () => {
    const rules = groupLimits(
      [
        perDay('m'),
        perDay('f'),
        perDay('m', { groupId: 'b', dayLessons: 2, dayMinutes: 120 }),
        perDay('f', { groupId: 'b', dayLessons: null }),
      ],
      nameOf,
      nameOf,
    );
    expect(
      rules.map(({ title, detail }) => [plainSpaces(title), detail]),
    ).toEqual([
      ['Une fois par jour au plus', 'Français et Mathématiques'],
      [
        '2 fois par jour au plus, 2 h par jour au plus',
        'Mathématiques, pour 2de B',
      ],
      ['Sans limite par jour', 'Français, pour 2de B'],
    ]);
  });

  it('says which subject comes after the other', () => {
    const gap = { subjectId: 'm', otherSubjectId: 'f', isRequired: true };
    expect(sayGap({ ...gap, kind: 'no_follow' }, nameOf)).toBe(
      'Français, jamais juste après Mathématiques',
    );
    expect(sayGap({ ...gap, kind: 'before' }, nameOf)).toBe(
      'Mathématiques, puis Français',
    );
    expect(sayGap({ ...gap, kind: 'day' }, nameOf)).toBe(
      'Mathématiques et Français',
    );
  });
});
