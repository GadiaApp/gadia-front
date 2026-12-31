import { SignedInAccount } from '@core/session';

export const ROLE_NAMES: Record<SignedInAccount['roles'][number], string> = {
  pupil: 'Élève',
  guardian: 'Responsable',
  teacher: 'Enseignant',
  supervisor: 'Surveillant',
  school_life: 'Vie scolaire',
  management: 'Direction',
  admin: 'Administrateur',
};

/** What each role opens, as in "l’espace Parents" */
export const SPACE_NAMES: typeof ROLE_NAMES = {
  pupil: 'Élèves',
  guardian: 'Parents',
  teacher: 'Professeurs',
  supervisor: 'Surveillants',
  school_life: 'Vie scolaire',
  management: 'Direction',
  admin: 'Administrateur',
};
