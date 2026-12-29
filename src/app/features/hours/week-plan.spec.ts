import {
  closesAfternoon,
  DayRow,
  outlineOf,
  problemsOf,
  reopen,
  rowsOf,
  Slot,
  slotsOf,
  USUAL_DAY,
  withoutAfternoon,
} from './week-plan';

const slot = (
  startMinute: number,
  endMinute: number,
  more: Partial<Slot> = {},
): Required<Slot> => ({
  weekday: 1,
  startMinute,
  endMinute,
  countedMinutes: 60,
  hasBreakAfter: false,
  hasRecessAfter: false,
  canStartInside: false,
  ...more,
});

const row = (kind: string, from: string, to: string): DayRow => ({
  kind,
  from,
  to,
  counted: '60',
});

describe('The hours of a day', () => {
  it('shows a break and a meal between the lessons', () => {
    const slots = [
      slot(480, 535, { hasRecessAfter: true }),
      slot(550, 605, { hasBreakAfter: true }),
      slot(780, 835),
    ];
    expect(rowsOf(slots, 1)).toEqual([
      row('lesson', '08:00', '08:55'),
      row('recess', '08:55', '09:10'),
      row('lesson', '09:10', '10:05'),
      row('meal', '10:05', '13:00'),
      row('lesson', '13:00', '13:55'),
    ]);
  });

  it('does not guess a break that the school never said', () => {
    const rows = rowsOf([slot(480, 535), slot(550, 605)], 1);
    expect(rows.map(({ kind }) => kind)).toEqual(['lesson', 'lesson']);
  });

  it('writes the slots back as they were', () => {
    const slots = [
      slot(480, 535, { hasRecessAfter: true }),
      slot(550, 605, { hasBreakAfter: true, countedMinutes: 55 }),
      slot(780, 835),
    ];
    expect(slotsOf(new Map([[1, rowsOf(slots, 1)]]))).toEqual(slots);
  });

  it('keeps the hours during which another lesson can start', () => {
    const slots = [slot(480, 535), slot(540, 595, { canStartInside: true })];
    const rows = rowsOf(slots, 1);
    expect(rows.map(({ inside }) => inside)).toEqual([undefined, 'yes']);
    expect(slotsOf(new Map([[1, rows]]))).toEqual(slots);
  });

  it('keeps a stop between two lessons that touch', () => {
    const slots = [slot(480, 540, { hasBreakAfter: true }), slot(540, 600)];
    expect(slotsOf(new Map([[1, rowsOf(slots, 1)]]))).toEqual(slots);
  });

  it('says what is wrong on each line', () => {
    const rows = [
      row('recess', '07:50', '08:00'),
      row('lesson', '08:00', ''),
      row('lesson', '09:00', '08:30'),
      row('lesson', '10:00', '11:00'),
      row('lesson', '10:30', '11:30'),
    ];
    expect(problemsOf(rows)).toEqual([
      'Une pause se place entre deux cours.',
      'Donnez le début et la fin.',
      'La fin doit être après le début.',
      undefined,
      'Cette ligne commence avant la fin de la précédente.',
    ]);
    expect(problemsOf(USUAL_DAY).filter(Boolean)).toEqual([]);
  });

  it('closes the afternoon, then opens it again', () => {
    const closed = withoutAfternoon(USUAL_DAY);
    expect(closed.at(-1)).toEqual(row('lesson', '11:00', '11:55'));
    expect(closesAfternoon(closed)).toBeTrue();
    expect(closesAfternoon(USUAL_DAY)).toBeFalse();
    expect(reopen(closed, USUAL_DAY)).toEqual(USUAL_DAY);
  });

  it('leaves the lines being typed out of the drawing', () => {
    const rows = [row('lesson', '08:00', '08:55'), row('lesson', '', '')];
    expect(outlineOf('Lundi', rows)).toEqual({
      label: 'Lundi',
      summary: '1 cours, de 8\u00a0h à 8\u00a0h\u00a055',
      blocks: [
        {
          from: 8,
          to: 535 / 60,
          text: '8\u00a0h à 8\u00a0h\u00a055',
          rest: false,
        },
      ],
      note: 'Après-midi fermé',
      problem: true,
    });
  });
});
