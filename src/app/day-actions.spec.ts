import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { PAUL, TestApp, useComputer } from './testing';

const STAFF = {
  ...PAUL,
  roles: ['school_life'],
  actions: [
    'structure.view',
    'timetable.view',
    'timetable.change',
    'room.book',
  ],
};
const DAY = '2027-03-09';
const CHOICES = {
  groups: [{ id: 'g1', kind: 'class', name: '2de B', classIds: ['g1'] }],
  teachers: [
    { id: 't1', firstName: 'Hélène', lastName: 'Faure' },
    { id: 't2', firstName: 'Enzo', lastName: 'Rey' },
  ],
  rooms: [{ id: 'r1', name: 'B204' }],
};
const lesson = (id: string, more: object = {}) => ({
  id,
  version: 3,
  date: DAY,
  startMinute: 600,
  endMinute: 655,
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
  groups: [{ id: 'g1', kind: 'class', name: '2de B' }],
  teachers: [CHOICES.teachers[0]],
  replacedTeachers: [],
  rooms: CHOICES.rooms,
  isRoomPending: false,
  isExtra: false,
  title: null,
  note: null,
  isReplaced: false,
  isAway: false,
  hasBegun: false,
  isCalled: false,
  pupilCount: 30,
  absentTeacherIds: [],
  closedRoomIds: [],
  isOuting: false,
  changedBy: null,
  changedAt: null,
  shownAt: null,
  ...more,
});
const dayOf = (more: object = {}) => ({
  day: DAY,
  canRepair: false,
  shownAt: null,
  absences: [],
  outings: [],
  closures: [],
  pending: [],
  settled: [],
  ...more,
});

describe('Acting on a day', () => {
  let app: TestApp;

  beforeEach(async () => {
    useComputer();
    app = new TestApp();
    await app.answer('/api/auth/session', STAFF);
  });
  afterEach(() => app.element.remove());

  const go = async (address: string) => {
    await TestBed.inject(Router).navigateByUrl(address);
    await app.settle();
  };
  const openDay = async (more: object = {}) => {
    await go(`/emploi-du-temps/aujourd-hui?jour=${DAY}`);
    await app.answer(`/api/days/${DAY}`, dayOf(more));
  };
  const text = () => app.text().replace(/\u00a0/g, ' ');
  const labelled = (name: string) =>
    [...app.element.querySelectorAll<HTMLElement>('label')].find((one) =>
      one.textContent!.trim().startsWith(name),
    )!;
  const tick = async (name: string) => {
    labelled(name).click();
    await app.settle();
  };
  const pick = async (label: string, value: string) => {
    const field = app.field(label);
    field.value = value;
    field.dispatchEvent(new Event('change'));
    await app.settle();
  };
  const press = async (name: string) => {
    [...app.element.querySelectorAll<HTMLElement>('button')]
      .find((one) => one.textContent!.replace(/\s+/g, ' ').trim() === name)!
      .click();
    await app.settle();
  };

  it('takes teachers along with a class that is out', async () => {
    const outing = {
      id: 'o1',
      group: { id: 'g1', name: '2de B' },
      startsOn: DAY,
      startMinute: 480,
      endsOn: DAY,
      endMinute: 1080,
    };
    await openDay({
      outings: [{ ...outing, escorts: [CHOICES.teachers[1]] }],
    });
    expect(text()).toContain('Avec Enzo Rey');
    await press('Une classe en sortie');
    await app.answer(`/api/schedules/choices?day=${DAY}`, CHOICES);
    await pick('Classe ou groupe', 'g1');
    const preview = '/api/group-absences/preview';
    const nothing = { lessons: [], left: [], alreadyAway: [] };
    await app.answer(preview, nothing);
    await tick('Faure Hélène');
    const asked = app.http.expectOne(preview);
    expect(asked.request.body.escortIds).toEqual(['t1']);
    asked.flush({ success: true, data: { ...nothing, left: [lesson('a')] } });
    await app.settle();
    expect(text()).toContain('1 cours des accompagnateurs sera à régler');
    await press('Noter la sortie');
    const sent = app.http.expectOne('/api/group-absences');
    expect(sent.request.body).toEqual(
      jasmine.objectContaining({ groupId: 'g1', escortIds: ['t1'] }),
    );
  });

  it('shows what a teacher is asked for, and lets it be changed', async () => {
    const absence = {
      id: 'd1',
      teacher: CHOICES.teachers[0],
      kind: 'duty',
      title: 'Jury',
      startsOn: DAY,
      startMinute: 480,
      endsOn: DAY,
      endMinute: 720,
    };
    await openDay({ absences: [absence] });
    await app.click('Modifier l’absence de Hélène Faure');
    expect(app.field('Objet').value).toBe('Jury');
    expect(text()).not.toContain('Lire le motif');
    app.type('Objet', 'Jury du bac');
    await app.settle();
    await press('Enregistrer');
    const { request } = app.http.expectOne('/api/teacher-absences/d1');
    expect(request.body).toEqual({
      startsOn: DAY,
      startMinute: 480,
      endsOn: DAY,
      endMinute: 720,
      duty: 'Jury du bac',
    });
  });

  it('moves a lesson to an hour that is pressed in the week', async () => {
    await openDay({ pending: [lesson('a', { absentTeacherIds: ['t1'] })] });
    await press('Autres choix');
    await app.answer(`/api/occurrences/a/rooms?day=${DAY}&startMinute=600`, {
      rooms: [],
    });
    await app.answer(
      '/api/occurrences/a/places?from=2027-03-08&to=2027-03-22',
      {
        places: [
          {
            day: '2027-03-10',
            startMinute: 480,
            endMinute: 535,
            isRoomFree: true,
            crossesRecess: false,
          },
        ],
        blocked: [],
        exchanges: [],
      },
    );
    await app.answer('/api/groups/g1/schedule?from=2027-03-08&to=2027-03-14', {
      isPublished: true,
      weeks: [],
      slots: [2, 3].map((weekday) => ({
        weekday,
        startMinute: 480,
        endMinute: 535,
        hasBreakAfter: false,
        hasRecessAfter: false,
      })),
      closures: [],
      lessons: [lesson('a')],
      duties: [],
      bookings: [],
      next: null,
    });
    app.element.querySelector<HTMLElement>('.ae-timetable__place')!.click();
    await app.settle();
    expect(app.field('Déplacer ce cours').value).toBe('2027-03-10 480');
    await app.answer(
      '/api/occurrences/a/rooms?day=2027-03-10&startMinute=480',
      { rooms: [] },
    );
    await press('Enregistrer');
    const { request } = app.http.expectOne('/api/occurrences/a/place');
    expect(request.body).toEqual({
      version: 3,
      isUrgent: false,
      day: '2027-03-10',
      startMinute: 480,
      roomIds: null,
    });
  });

  it('offers another room when only the room is missing', async () => {
    await openDay({
      pending: [lesson('a', { closedRoomIds: ['r1'] })],
      closures: [
        {
          id: 'c',
          version: 1,
          title: 'Travaux',
          room: CHOICES.rooms[0],
          startsOn: DAY,
          startMinute: 480,
          endsOn: DAY,
          endMinute: 1080,
        },
      ],
    });
    expect(text()).toContain('B204 n’est pas disponible');
    expect(text()).toContain('B204, Travaux');
    const names = [...app.element.querySelectorAll('ae-lesson-to-fix button')];
    expect(names.map((one) => one.textContent!.trim())).toEqual([
      'Changer de salle',
      'Annuler',
      'Autres choix',
    ]);
    await press('Rouvrir');
    expect(app.http.expectOne('/api/bookings/c').request.method).toBe('DELETE');
  });

  it('declares several teachers, asked elsewhere', async () => {
    await openDay();
    await press('Déclarer une absence');
    await app.answer(`/api/schedules/choices?day=${DAY}`, CHOICES);
    await tick('Demandé ailleurs');
    await press('Plusieurs professeurs');
    await tick('Tout choisir (2)');
    app.type('Objet', 'Jury');
    await app.settle();
    await press('Noter la demande');
    const { request } = app.http.expectOne('/api/teacher-absences');
    expect(request.body.duty).toBe('Jury');
    expect(request.body.teacherIds.toSorted()).toEqual(['t1', 't2']);
    expect('reason' in request.body).toBeFalse();
  });

  it('only adds a lesson once the ones that it replaces are accepted', async () => {
    await openDay();
    await press('Ajouter un cours');
    await app.answer(`/api/schedules/choices?day=${DAY}`, CHOICES);
    await app.answer('/api/subjects', [
      { id: 's', name: 'Anglais', isActive: true, isGeneric: false },
      { id: 'm', name: 'Réunion', isActive: true, isGeneric: true },
    ]);
    await app.answer(`/api/days/${DAY}/staff`, {
      people: [
        {
          id: 'k',
          firstName: 'Karim',
          lastName: 'Picard',
          roles: ['supervisor'],
        },
      ],
    });
    expect(() => app.field('Nom du cours')).toThrowError();
    await pick('Matière ou activité', 's');
    expect(text()).not.toContain('Picard');
    await pick('Matière ou activité', 'm');
    expect(text()).toContain('Intervenants');
    await tick('Picard Karim');
    await pick('Début', '10:00');
    await pick('Fin', '11:00');
    app.http.expectNone('/api/occurrences/check');
    await tick('2de B');
    await app.answer('/api/occurrences/check', {
      isOpen: true,
      clashes: [],
      canReplace: true,
      lessons: [lesson('a')],
      rooms: [{ id: 'r1', name: 'B204', capacity: 30 }],
    });
    expect(text()).toContain('1 cours sera annulé');
    const add = () => app.button('Ajouter ce cours') as HTMLButtonElement;
    expect(add().disabled).toBeTrue();
    await tick('Remplacer ces cours');
    await pick('Salle, facultative', 'later');
    add().click();
    const { request } = app.http.expectOne('/api/occurrences');
    expect(request.body).toEqual(
      jasmine.objectContaining({
        day: DAY,
        startMinute: 600,
        endMinute: 660,
        groupIds: ['g1'],
        roomIds: [],
        isRoomPending: true,
        subjectId: 'm',
        teacherIds: ['k'],
        replaced: [{ id: 'a', version: 3 }],
      }),
    );
  });

  it('cancels what is left in the list, and never what was called', async () => {
    await go(`/emploi-du-temps/aujourd-hui/plusieurs?jour=${DAY}`);
    await app.answer(`/api/days/${DAY}/lessons`, {
      lessons: [
        lesson('a'),
        lesson('b', { startMinute: 700, endMinute: 755 }),
        lesson('c', { isCalled: true }),
        lesson('d', { hasBegun: true }),
      ],
    });
    await app.answer(`/api/schedules/choices?day=${DAY}`, CHOICES);
    expect(text()).toContain('2 cours à venir');
    app.type('Jusqu’à', '11:00');
    await app.settle();
    expect(text()).toContain('1 cours à venir');
    await press('Annuler 1 cours');
    const { request } = app.http.expectOne('/api/occurrences/cancellations');
    expect(request.body).toEqual({
      isUrgent: false,
      lessons: [{ id: 'a', version: 3 }],
    });
  });

  it('asks for what is free, and decides on what others asked', async () => {
    await go('/reservations?semaine=2027-03-08');
    const asked = {
      id: 'k',
      version: 1,
      kind: 'booking',
      state: 'asked',
      title: 'Exposés',
      room: CHOICES.rooms[0],
      equipment: null,
      author: CHOICES.teachers[0],
      startsOn: DAY,
      startMinute: 840,
      endsOn: DAY,
      endMinute: 900,
      isOwn: false,
      canDecide: true,
      canRemove: true,
    };
    const url = '/api/bookings?from=2027-03-08&to=2027-03-14';
    await app.answer(url, { canClose: true, bookings: [asked] });
    expect(text()).toContain('À décider');
    await press('Accepter');
    const decided = app.http.expectOne('/api/bookings/k/decision');
    expect(decided.request.body).toEqual({ version: 1, isAccepted: true });
    decided.flush({ success: true, data: null });
    await app.settle();
    await app.answer(url, { canClose: true, bookings: [] });

    await press('Réserver');
    await pick('Jour', DAY);
    await pick('Début', '14:00');
    await pick('Fin', '15:00');
    await app.answer(
      `/api/bookings/free?day=${DAY}&startMinute=840&endMinute=900`,
      { rooms: [], equipment: [{ id: 'e', name: 'Portables 1' }] },
    );
    await pick('Salle ou matériel', 'equipmentId e');
    app.type('Pour quoi faire', 'Recherches');
    await app.settle();
    app.element
      .querySelector<HTMLFormElement>('form#ask')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    const { request } = app.http.expectOne('/api/bookings');
    expect(request.body).toEqual({
      equipmentId: 'e',
      title: 'Recherches',
      kind: 'booking',
      startsOn: DAY,
      startMinute: 840,
      endsOn: DAY,
      endMinute: 900,
    });
  });
});
