import { Action } from '@core/abilities';

/**
 * What each right lets a person do. A right added to the API does not compile until it has a
 * text here.
 */
export const ACTION_NAMES: Record<Action, string> = {
  'pupil.identity': 'Voir le nom, la classe et les groupes des élèves',
  'pupil.record': 'Voir la date de naissance et les coordonnées des élèves',
  'pupil.guardians': 'Voir les responsables et savoir comment les joindre',
  'person.update': 'Modifier les fiches et les responsables',
  'family_account.manage':
    'Gérer les comptes des élèves et de leurs responsables',
  'staff.manage': 'Gérer le personnel',
  'log.read': 'Lire le journal',
  'school.update': 'Changer le nom et le logo de l’établissement',
  'rights.adjust': 'Régler les droits',
  'sign_in.adjust': 'Régler la connexion à Gadia et l’ENT',
  'pupil.enrol': 'Inscrire les élèves dans les classes et les groupes',
  'class.manage': 'Gérer les classes, les groupes et les enseignements',
  'structure.view': 'Voir l’année, les matières et les salles',
  'import.run': 'Importer des élèves, des professeurs et des classes',
  'timetable.view':
    'Voir l’emploi du temps des classes, des professeurs et des salles',
  'timetable.build': 'Construire et publier l’emploi du temps',
  'timetable.change':
    'Noter les absences des professeurs et les sorties, et changer les cours du jour',
  'lesson.note': 'Écrire un mot aux élèves sur ses propres cours',
  'lesson.room':
    'Choisir la salle de ses propres cours, quand elle est à choisir',
  'room.book': 'Demander une salle ou du matériel',
  'attendance.call': 'Faire l’appel',
  'attendance.correct':
    'Corriger les appels des jours passés, et voir ce qui a été corrigé',
  'attendance.day': 'Voir les absents du jour et les appels qui manquent',
  'attendance.class':
    'Voir les absences de la classe dont on est professeur principal',
  'attendance.handle': 'Traiter les absences des élèves, et lire leur motif',
  'attendance.study':
    'Faire l’appel en permanence et au CDI, et voir qui peut sortir',
  'attendance.settings': 'Régler l’appel, les motifs d’absence et les seuils',
  'absence.follow': 'Voir ses absences, ou celles de ses enfants',
  'absence.justify': 'Expliquer une absence de ses enfants',
  'absence.reason': 'Lire le motif de l’absence d’un professeur',
  'pupil.timetable': 'Voir l’emploi du temps des élèves',
  'structure.manage': 'Gérer l’année, les matières et les salles',
  'display.manage': 'Relier et composer les écrans d’information',
  'display.write': 'Écrire les messages des écrans d’information',
  'alert.start': 'Déclencher une alerte sur les écrans',
  'alert.end': 'Mettre fin à une alerte',
  'alert.manage': 'Régler les alertes',
};
