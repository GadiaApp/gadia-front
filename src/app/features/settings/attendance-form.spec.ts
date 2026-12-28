import { readSettings } from './attendance-form';

const TYPED = {
  rollCallDelay: '15',
  reminderDays: '8',
  halfDayCut: '13:00',
  firstThreshold: '4',
  secondThreshold: '10',
  countsPartHalfDays: false,
};

describe('Attendance settings', () => {
  it('are read from what is typed', () => {
    expect(readSettings(TYPED)).toEqual({
      rollCallDelay: 15,
      reminderDays: 8,
      halfDayCut: 780,
      firstThreshold: 4,
      secondThreshold: 10,
      countsPartHalfDays: false,
    });
  });

  it('are not sent while something is missing or makes no sense', () => {
    for (const wrong of [
      { rollCallDelay: '' },
      { rollCallDelay: '61' },
      { reminderDays: '0' },
      { halfDayCut: '' },
      { halfDayCut: '09:00' },
      { firstThreshold: '4.5' },
      { secondThreshold: '4' },
    ])
      expect(readSettings({ ...TYPED, ...wrong }))
        .withContext(JSON.stringify(wrong))
        .toBeNull();
  });
});
