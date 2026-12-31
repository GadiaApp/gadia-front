import { Response } from '@core/api-client';
import { SPACE_NAMES } from '@shared/roles';
import { listed } from '@shared/texts';

export type Settings = Response<'sign_in_settings.show'>;
export type Provider = Settings['providers'][number];
export type Space = Settings['spaces'][number];

/** What the school chooses for one space */
export type Choice = Pick<
  Space,
  'role' | 'isGadiaAllowed' | 'providerIds' | 'message'
>;

export const isClosed = ({ isGadiaAllowed, providerIds }: Choice) =>
  !isGadiaAllowed && providerIds.length === 0;

/** An open space has no message: people never read it */
export const choiceOf = (choice: Choice): Choice => ({
  role: choice.role,
  isGadiaAllowed: choice.isGadiaAllowed,
  providerIds: [...choice.providerIds].sort(),
  message: isClosed(choice) ? choice.message?.trim() || null : null,
});

export const isSame = (one: Choice, other: Choice) =>
  JSON.stringify(choiceOf(one)) === JSON.stringify(choiceOf(other));

/** "Compte Gadia et Mon ENT", or "Fermé" */
export function describeChoice(choice: Choice, providers: Provider[]): string {
  if (isClosed(choice)) return 'Fermé';
  const names = providers
    .filter(({ id }) => choice.providerIds.includes(id))
    .map(({ name }) => name);
  return listed([...(choice.isGadiaAllowed ? ['Compte Gadia'] : []), ...names]);
}

/** Spaces that would close without this provider */
export const onlyOpenedBy = ({ id }: Provider, spaces: Space[]) =>
  spaces.filter(
    ({ isGadiaAllowed, providerIds }) =>
      !isGadiaAllowed && providerIds.length === 1 && providerIds[0] === id,
  );

/** "élèves", as in "412 élèves": the name of a space is not always the one of its people */
const PEOPLE: typeof SPACE_NAMES = {
  pupil: 'élèves',
  guardian: 'parents',
  teacher: 'professeurs',
  supervisor: 'surveillants',
  school_life: 'personnes de la vie scolaire',
  management: 'personnes de la direction',
  admin: 'administrateurs',
};

export const countPeople = (role: Choice['role'], count: number) => {
  const name = PEOPLE[role];
  const one = name.replace(/s\b/, '');
  return `${count.toLocaleString('fr-FR')} ${count > 1 ? name : one}`;
};
