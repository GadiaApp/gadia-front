import { TestBed } from '@angular/core/testing';

import { ClassSettingDraft, ClassSettings } from './class-settings';
import { Classes } from './class-texts';
import { GroupsStore } from './groups-store';

const CLASSES: Classes = {
  version: 1,
  classes: [{ id: 'A', name: '1re A', maxSize: 30, trainingIds: [] }],
  rules: [],
  maxElectives: null,
  priorities: ['options', 'apart', 'together', 'behaviour', 'sizes'],
  gathered: [],
  planTypes: [],
  pupils: [
    {
      id: 'Léa',
      firstName: 'Léa',
      lastName: 'Petit',
      className: null,
      trainingId: null,
      subjectIds: [],
      optionIds: ['Latin'],
    },
  ],
  wishes: [],
  plan: null,
};

const open = async () => {
  const store = {
    subjectName: (id: string) => id,
    trainings: () => [],
    hasSpecialities: () => false,
  };
  await TestBed.configureTestingModule({
    imports: [ClassSettings],
    providers: [{ provide: GroupsStore, useValue: store }],
  }).compileComponents();
  const page = TestBed.createComponent(ClassSettings);
  page.componentRef.setInput('classes', CLASSES);
  const asked: ClassSettingDraft[] = [];
  page.componentInstance.asked.subscribe(({ setting }) => asked.push(setting));
  await page.whenStable();
  const element: HTMLElement = page.nativeElement;
  const click = async (selector: string, text: string) => {
    const all = [...element.querySelectorAll<HTMLElement>(selector)];
    all.find((one) => one.textContent?.includes(text))!.click();
    await page.whenStable();
  };
  return { page, element, asked, click };
};

describe('What the school wants for its classes', () => {
  it('asks for the criteria that somebody ticks, with what to do', async () => {
    const { page, element, asked, click } = await open();
    await click('label', 'Comportements répartis');
    await click('label', 'Ancienne classe');
    await click('label', 'Regrouper');
    const choice = element.querySelector('select')!;
    choice.value = 'spread';
    choice.dispatchEvent(new Event('change'));
    await page.whenStable();
    await click('button', 'Proposer des classes');
    expect(asked).toEqual([
      {
        classes: [{ classId: 'A', maxSize: 30 }],
        rules: [
          {
            subjectId: 'Latin',
            classIds: [],
            maxClasses: null,
            isSpread: true,
          },
        ],
        maxElectives: null,
        priorities: ['options', 'apart', 'together', 'formerClasses', 'sizes'],
        gathered: ['formerClasses'],
        planTypes: [],
      },
    ]);
  });

  it('wants to know which support plans count', async () => {
    const { element, click } = await open();
    await click('label', 'Projets d’accompagnement');
    expect(element.textContent).toContain('Choisissez au moins un type');
    expect(element.textContent).not.toContain('Proposer des classes');
  });
});
