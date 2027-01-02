import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient } from '@core/api-client';
import { Proof } from '@core/proof';
import { PageLayout } from '@shared/page-layout';

import { ChildPhotos } from '../account/child-photos';
import { ClassPhotos } from './class-photos';
import { sortFiles } from './photo-texts';
import { PupilPhoto } from './pupil-photo';
import { StaffPhotos } from './staff-photos';

const PHOTO = 'data:image/jpeg;base64,AAAA';

describe('Photos', () => {
  const calls: [string, unknown][] = [];

  /** A false API that answers by the name of the route */
  const setUp = async (answers: Record<string, unknown>, rights: string[]) => {
    calls.length = 0;
    const call = (name: string, input?: unknown) => {
      calls.push([name, input]);
      return of(answers[name] ?? null);
    };
    const proof = { before: (change: Observable<unknown>) => change };
    await TestBed.configureTestingModule({
      providers: [
        { provide: ApiClient, useValue: { call } },
        provideRouter([]),
        { provide: Proof, useValue: proof },
        {
          provide: Abilities,
          useValue: { can: (one: string) => rights.includes(one) },
        },
      ],
    }).compileComponents();
  };
  const names = () => calls.map(([name]) => name);

  const group = {
    name: '2de B',
    pupils: [
      { id: 'a', firstName: 'Maxime', lastName: 'Bouet', photo: PHOTO },
      { id: 'b', firstName: 'Tony', lastName: 'Delhaye', photo: null },
    ],
  };
  const openClass = async (rights: string[]) => {
    const pupil = { photo: PHOTO, canChange: true, isAllowed: true };
    await setUp({ 'photos.group': group, 'photos.pupil': pupil }, rights);
    const page = TestBed.createComponent(ClassPhotos);
    page.componentRef.setInput('groupId', 'g');
    page.componentRef.setInput('heading', '2de B, 2026-2027');
    await page.whenStable();
    return page.nativeElement as HTMLElement;
  };

  it('shows each pupil with the name under the photo', async () => {
    const element = await openClass(['photo.view']);
    const items = [...element.querySelectorAll('li')];
    expect(items.map((one) => one.textContent?.trim())).toEqual([
      'BouetMaxime',
      'DelhayeTony',
    ]);
    expect(items.map((one) => !!one.querySelector('img'))).toEqual([
      true,
      false,
    ]);
    expect(element.querySelector('li button')).toBeNull();
    expect(element.querySelector('[data-print] h2')?.textContent).toContain(
      '2de B, 2026-2027',
    );
  });

  it('opens a photo only for those who can change it', async () => {
    const element = await openClass(['photo.view', 'photo.change']);
    const button = element.querySelector('li button');
    expect(button?.getAttribute('aria-label')).toBe('Photo de Maxime Bouet');
  });

  it('shows the teachers of the class, with what they teach', async () => {
    const people = [
      {
        id: 't',
        firstName: 'Claire',
        lastName: 'Petit',
        photo: null,
        subjects: ['Mathématiques', 'NSI'],
      },
    ];
    await setUp({ 'photos.group': group, 'photos.team': { people } }, [
      'photo.view',
      'photo.change',
    ]);
    const page = TestBed.createComponent(ClassPhotos);
    page.componentRef.setInput('groupId', 'g');
    page.componentRef.setInput('heading', '2de B');
    await page.whenStable();
    const element = page.nativeElement as HTMLElement;
    [...element.querySelectorAll('label')]
      .find((one) => one.textContent?.includes('Équipe'))!
      .click();
    await page.whenStable();
    const [teacher, ...others] = element.querySelectorAll('li');
    expect(teacher.textContent).toContain('Mathématiques, NSI');
    expect(teacher.querySelector('button')).toBeNull();
    expect(others).toEqual([]);
  });

  const openStaff = async (rights: string[]) => {
    const { pupils: people } = group;
    await setUp({ 'photos.staff': { people } }, rights);
    TestBed.overrideComponent(StaffPhotos, {
      remove: { imports: [PageLayout] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const page = TestBed.createComponent(StaffPhotos);
    await page.whenStable();
    return page.nativeElement as HTMLElement;
  };

  it('only lets the management export and change those of the staff', async () => {
    const manager = await openStaff(['photo.view', 'photo.import']);
    const links = [...manager.querySelectorAll('a[download]')];
    expect(links.map((one) => one.getAttribute('href'))).toEqual(
      ['pupils', 'teachers', 'staff'].map(
        (kind) => `/api/photos/export?kind=${kind}`,
      ),
    );
    expect(manager.querySelectorAll('li button').length).toBe(2);
  });

  it('only shows them to the others', async () => {
    const teacher = await openStaff(['photo.view', 'photo.change']);
    expect(teacher.querySelectorAll('li').length).toBe(2);
    expect(teacher.querySelector('li button, a[download]')).toBeNull();
  });

  const openPupil = async (answer: object) => {
    await setUp({ 'photos.pupil': answer }, ['photo.view', 'photo.change']);
    const page = TestBed.createComponent(PupilPhoto);
    page.componentRef.setInput('pupilId', 'a');
    await page.whenStable();
    const element = page.nativeElement as HTMLElement;
    const buttons = () =>
      [...element.querySelectorAll('button:not([role="switch"])')].map((one) =>
        one.textContent?.trim(),
      );
    return { page, element, buttons };
  };

  it('offers a file or the webcam, and removes the photo', async () => {
    const { page, element, buttons } = await openPupil({
      photo: PHOTO,
      canChange: true,
      isAllowed: true,
    });
    expect(buttons()).toEqual([
      'Choisir un fichier',
      'Activer la webcam',
      'Supprimer la photo',
    ]);
    [...element.querySelectorAll('button')]
      .find((one) => one.textContent?.includes('Supprimer'))!
      .click();
    await page.whenStable();
    expect(names()).toEqual(['photos.pupil', 'photos.remove', 'photos.pupil']);
  });

  it('takes no photo once the family has refused', async () => {
    const { buttons, element } = await openPupil({
      photo: null,
      canChange: true,
      isAllowed: false,
    });
    expect(buttons()).toEqual([]);
    expect(element.textContent).toContain('Diffusion autorisée');
  });

  it('says nothing of the refusal to those who only look', async () => {
    const { element, buttons } = await openPupil({
      photo: null,
      canChange: false,
      isAllowed: null,
    });
    expect(buttons()).toEqual([]);
    expect(element.textContent?.trim()).toBe('Pas de photo.');
  });

  it('lets a guardian decide for the children they answer for', async () => {
    const child = (id: string, canJustify: boolean) => ({
      pupil: { id, firstName: id, lastName: 'Martin', className: null },
      canJustify,
    });
    const children = [child('Léa', true), child('Paul', false)];
    await setUp(
      {
        'family_attendance.index': { children },
        'photos.child': { isAllowed: true, hasPhoto: true },
      },
      ['photo.allow'],
    );
    const page = TestBed.createComponent(ChildPhotos);
    await page.whenStable();
    const element = page.nativeElement as HTMLElement;
    expect(element.textContent).toContain('photographie de Léa Martin');
    expect(element.textContent).not.toContain('Paul');
    element.querySelector<HTMLElement>('[role="switch"]')!.click();
    await page.whenStable();
    expect(calls.at(-1)).toEqual([
      'photos.allow_child',
      { params: { id: 'Léa' }, body: { isAllowed: false } },
    ]);
  });

  it('sorts the files between those with an owner and the others', () => {
    const person = {
      id: 'a',
      firstName: 'Léa',
      lastName: 'Martin',
      className: '2de B',
    };
    const files = [{ name: 'MARTIN_Lea.jpg' }, { name: 'logo.png' }];
    expect(
      sortFiles(files, [
        { person, doubt: null },
        { person: null, doubt: 'unknown' },
      ]),
    ).toEqual({
      ready: [{ file: files[0], person }],
      left: [
        {
          file: files[1],
          text: 'Aucune personne ne porte ce nom ou ce numéro.',
        },
      ],
    });
  });
});
