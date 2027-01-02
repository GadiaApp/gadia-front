import { IconName } from '@gadia/aether-ui';

import { Abilities } from '@core/abilities';

/**
 * Titles of the menu, in their order
 */
export const PAGE_GROUPS = [
  'Emploi du temps',
  'Vie scolaire',
  'Établissement',
  'Personnes',
  'Administration',
] as const;

export type PageGroup = (typeof PAGE_GROUPS)[number];

/**
 * Page of the application, as the menu and the home present it.
 */
export interface PageEntry {
  address: string;
  group: PageGroup;
  icon: IconName;
  label: string;

  /** What the page is for, in one sentence */
  detail: string;
  button: string;
  isOpen: (abilities: Abilities) => boolean;
}

export const SCHOOL_PAGES: PageEntry[] = [
  {
    address: '/emploi-du-temps',
    group: 'Emploi du temps',
    icon: 'calendar-blank',
    label: 'Mon emploi du temps',
    detail: 'Voyez vos cours, vos salles et les changements à venir.',
    button: 'Voir ma semaine',
    isOpen: (abilities) => abilities.hasLessons(),
  },
  {
    address: '/emploi-du-temps',
    group: 'Emploi du temps',
    icon: 'calendar-blank',
    label: 'Cours de mes enfants',
    detail: 'Voyez leurs cours, leurs salles et les changements à venir.',
    button: 'Voir la semaine',
    isOpen: (abilities) => abilities.hasChildren() && !abilities.hasLessons(),
  },
  {
    address: '/appel',
    group: 'Emploi du temps',
    icon: 'clipboard-text',
    label: 'Appel',
    detail: 'Notez les absents et les retards de votre cours.',
    button: 'Faire l’appel',
    isOpen: (abilities) =>
      abilities.can('attendance.call') &&
      (abilities.hasLessons() || !abilities.can('attendance.correct')),
  },
  {
    address: '/emploi-du-temps/aujourd-hui',
    group: 'Emploi du temps',
    icon: 'sun-horizon',
    label: 'Aujourd’hui',
    detail: 'Notez une absence, puis remplacez, annulez ou déplacez les cours.',
    button: 'Voir la journée',
    isOpen: (abilities) => abilities.can('timetable.change'),
  },
  {
    address: '/emploi-du-temps/ensemble',
    group: 'Emploi du temps',
    icon: 'rows',
    label: 'Vue d’ensemble',
    detail:
      'Voyez les cours de chaque classe, professeur ou salle, et qui est libre.',
    button: 'Voir tous les cours',
    isOpen: (abilities) => abilities.can('timetable.view'),
  },
  {
    address: '/reservations',
    group: 'Emploi du temps',
    icon: 'calendar-plus',
    label: 'Réservations',
    detail: 'Demandez une salle ou du matériel, et suivez la réponse.',
    button: 'Voir les réservations',
    isOpen: (abilities) => abilities.can('room.book'),
  },
  {
    address: '/emploi-du-temps/construire',
    group: 'Emploi du temps',
    icon: 'grid-four',
    label: 'Construire',
    detail: 'Préparez les emplois du temps, puis publiez-les.',
    button: 'Ouvrir le brouillon',
    isOpen: (abilities) => abilities.can('timetable.build'),
  },
  {
    address: '/emploi-du-temps/seances',
    group: 'Emploi du temps',
    icon: 'squares-four',
    label: 'Séances',
    detail: 'Partagez les heures de chaque enseignement en séances.',
    button: 'Préparer les séances',
    isOpen: (abilities) => abilities.can('timetable.build'),
  },
  {
    address: '/emploi-du-temps/horaires',
    group: 'Emploi du temps',
    icon: 'clock',
    label: 'Horaires',
    detail: 'Donnez les heures de cours, et les semaines A et B.',
    button: 'Voir les horaires',
    isOpen: (abilities) => abilities.can('structure.manage'),
  },
  {
    address: '/emploi-du-temps/contraintes',
    group: 'Emploi du temps',
    icon: 'sliders',
    label: 'Contraintes',
    detail:
      'Dites qui n’est pas disponible, et ce que la grille doit respecter.',
    button: 'Voir les contraintes',
    isOpen: (abilities) => abilities.can('timetable.build'),
  },
  {
    address: '/mes-absences',
    group: 'Vie scolaire',
    icon: 'envelope-simple',
    label: 'Absences de mes enfants',
    detail: 'Expliquez une absence à l’établissement, ou annoncez-en une.',
    button: 'Voir leurs absences',
    isOpen: (abilities) =>
      abilities.can('absence.follow') && abilities.hasChildren(),
  },
  {
    address: '/mes-absences',
    group: 'Vie scolaire',
    icon: 'user-minus',
    label: 'Mes absences',
    detail: 'Voyez vos absences et vos retards, et où en sont les réponses.',
    button: 'Voir mes absences',
    isOpen: (abilities) =>
      abilities.can('absence.follow') && !abilities.hasChildren(),
  },
  {
    address: '/absences',
    group: 'Vie scolaire',
    icon: 'user-minus',
    label: 'Absences et retards',
    detail:
      'Voyez qui manque aujourd’hui, et les appels qui ne sont pas encore faits.',
    button: 'Voir les absents',
    isOpen: (abilities) => abilities.can('attendance.day'),
  },
  {
    address: '/permanence',
    group: 'Vie scolaire',
    icon: 'books',
    label: 'Permanence et CDI',
    detail: 'Faites l’appel des élèves qui n’ont pas cours.',
    button: 'Voir les heures',
    isOpen: (abilities) => abilities.can('attendance.study'),
  },
  {
    address: '/sorties',
    group: 'Vie scolaire',
    icon: 'sign-out',
    label: 'Sorties',
    detail: 'Cherchez un élève pour savoir s’il peut sortir maintenant.',
    button: 'Chercher un élève',
    isOpen: (abilities) => abilities.can('attendance.study'),
  },
  {
    address: '/ma-classe/absences',
    group: 'Vie scolaire',
    icon: 'users-three',
    label: 'Absences de ma classe',
    detail:
      'Suivez les absences et les retards de la classe dont vous êtes professeur principal.',
    button: 'Voir la semaine',
    isOpen: (abilities) => abilities.can('attendance.class'),
  },
  {
    address: '/carnet',
    group: 'Vie scolaire',
    icon: 'note-pencil',
    label: 'Carnet de mes enfants',
    detail:
      'Lisez ce que l’établissement vous écrit, et dites que vous l’avez lu.',
    button: 'Ouvrir le carnet',
    isOpen: (abilities) =>
      abilities.can('record.follow') && abilities.hasChildren(),
  },
  {
    address: '/carnet',
    group: 'Vie scolaire',
    icon: 'note-pencil',
    label: 'Mon carnet',
    detail: 'Lisez ce que l’établissement vous écrit.',
    button: 'Ouvrir mon carnet',
    isOpen: (abilities) =>
      abilities.can('record.follow') && !abilities.hasChildren(),
  },
  {
    address: '/suivi',
    group: 'Vie scolaire',
    icon: 'flag',
    label: 'Suivi des élèves',
    detail:
      'Signalez un incident, donnez une punition ou écrivez aux familles.',
    button: 'Ouvrir le suivi',
    isOpen: (abilities) => abilities.can('record.write'),
  },
  {
    address: '/retenues',
    group: 'Vie scolaire',
    icon: 'clock-countdown',
    label: 'Retenues',
    detail: 'Voyez les retenues du jour, et notez qui est venu.',
    button: 'Voir les retenues',
    isOpen: (abilities) => abilities.can('detention.watch'),
  },
  {
    address: '/amenagements',
    group: 'Vie scolaire',
    icon: 'handshake',
    label: 'Aménagements',
    detail: 'Voyez ce qu’il faut adapter pour certains élèves.',
    button: 'Voir les aménagements',
    isOpen: (abilities) =>
      abilities.can('support.apply') || abilities.can('support.manage'),
  },
  {
    address: '/ma-classe/suivi',
    group: 'Vie scolaire',
    icon: 'book-open',
    label: 'Suivi de ma classe',
    detail:
      'Lisez les punitions et les mots de la classe dont vous êtes professeur principal.',
    button: 'Voir le suivi',
    isOpen: (abilities) => abilities.can('record.class'),
  },
  {
    address: '/classes',
    group: 'Établissement',
    icon: 'chalkboard-teacher',
    label: 'Classes et groupes',
    detail: 'Voyez les élèves et les professeurs de chaque classe.',
    button: 'Voir les classes',
    isOpen: (abilities) => abilities.can('structure.view'),
  },
  {
    address: '/enseignements',
    group: 'Établissement',
    icon: 'book-open-text',
    label: 'Enseignements',
    detail: 'Choisissez qui enseigne chaque matière, dans chaque classe.',
    button: 'Voir les enseignements',
    isOpen: (abilities) => abilities.can('class.manage'),
  },
  {
    address: '/matieres',
    group: 'Établissement',
    icon: 'bookmarks-simple',
    label: 'Matières',
    detail: 'Créez les matières, et dites qui peut les enseigner.',
    button: 'Voir les matières',
    isOpen: (abilities) => abilities.can('structure.manage'),
  },
  {
    address: '/salles',
    group: 'Établissement',
    icon: 'door-open',
    label: 'Salles',
    detail: 'Voyez les salles, leur type et leur nombre de places.',
    button: 'Voir les salles',
    isOpen: (abilities) => abilities.can('structure.view'),
  },
  {
    address: '/annee',
    group: 'Établissement',
    icon: 'calendar-dots',
    label: 'Année scolaire',
    detail: 'Voyez les trimestres, les vacances et les niveaux.',
    button: 'Voir l’année',
    isOpen: (abilities) => abilities.can('structure.view'),
  },
  {
    address: '/questionnaires',
    group: 'Établissement',
    icon: 'clipboard-text',
    label: 'Questionnaires papier',
    detail: 'Demandez leurs vœux aux élèves sur papier, puis scannez-les.',
    button: 'Voir les questionnaires',
    isOpen: (abilities) => abilities.can('form.manage'),
  },
  {
    address: '/personnes',
    group: 'Personnes',
    icon: 'users',
    label: 'Personnes',
    detail:
      'Retrouvez un élève ou un responsable, et imprimez les codes d’une classe.',
    button: 'Ouvrir la liste',
    isOpen: (abilities) => abilities.can('family_account.manage'),
  },
  {
    address: '/trombinoscopes',
    group: 'Personnes',
    icon: 'student',
    label: 'Trombinoscopes',
    detail: 'Voyez les photos des professeurs et des personnels.',
    button: 'Voir les photos',
    isOpen: (abilities) => abilities.can('photo.view'),
  },
  {
    address: '/personnel',
    group: 'Personnes',
    icon: 'identification-badge',
    label: 'Personnel',
    detail: 'Donnez ou terminez un rôle dans l’établissement.',
    button: 'Gérer le personnel',
    isOpen: (abilities) => abilities.can('staff.manage'),
  },
  {
    address: '/prets',
    group: 'Personnes',
    icon: 'key',
    label: 'Prêts de droits',
    detail: 'Prêtez vos droits à un collègue pendant une absence.',
    button: 'Voir les prêts',
    isOpen: (abilities) => abilities.canLend(),
  },
  {
    address: '/ecrans',
    group: 'Administration',
    icon: 'monitor',
    label: 'Écrans',
    detail:
      'Choisissez ce que montrent les écrans du hall et des étages, et écrivez leurs messages.',
    button: 'Voir les écrans',
    isOpen: (abilities) =>
      abilities.canAny(['display.manage', 'display.write', 'alert.start']),
  },
  {
    address: '/journal',
    group: 'Administration',
    icon: 'list-magnifying-glass',
    label: 'Journal',
    detail: 'Voyez qui s’est connecté, et qui a consulté ou modifié une fiche.',
    button: 'Lire le journal',
    isOpen: (abilities) => abilities.can('log.read'),
  },
  {
    address: '/reglages',
    group: 'Administration',
    icon: 'gear-six',
    label: 'Réglages',
    detail:
      'Changez le nom et le logo de l’établissement, les motifs d’absence ou certains droits.',
    button: 'Ouvrir les réglages',
    isOpen: (abilities) => abilities.can('school.update'),
  },
];
