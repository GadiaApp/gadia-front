import { Action } from '@core/abilities';
import { Response } from '@core/api-client';
import { formatDay } from '@shared/dates';
import { loggedName } from '@shared/person-name';
import { ROLE_NAMES, SPACE_NAMES } from '@shared/roles';
import { counted, ofName as of } from '@shared/texts';

export type SecurityEvent = Response<'logs.security'>['events'][number];
export type Access = Response<'logs.accesses'>['accesses'][number];
export type Kind = SecurityEvent['kind'];

const inside = (person: Parameters<typeof loggedName>[0]) =>
  loggedName(person).replace(/^Une personne/, 'une personne');

const capitalised = (text: string) => text[0].toUpperCase() + text.slice(1);

const roleOf = (detail: string | null) =>
  (ROLE_NAMES as Record<string, string>)[detail ?? ''] ?? 'inconnu';

const GUARDIAN_ACCESS: Record<string, string> = {
  full: 'complet',
  follow: 'limité au suivi',
  none: 'retiré',
};

const SETTINGS: Record<string, string> = {
  'teacher.pupil.guardians':
    'Accès des enseignants aux responsables de leurs élèves',
  'head_teacher.photo.change':
    'Modification des photos par les professeurs principaux',
  'substitution.offers': 'Remplacements proposés aux professeurs',
  'transit.network': 'Réseaux de transport des écrans',
  'transit.stations': 'Arrêts des écrans',
  'weather.town': 'Commune de la météo des écrans',
};

const STATES: Record<string, string> = { on: 'activé', off: 'désactivé' };

function describeSetting(detail: string | null) {
  const [key, state] = (detail ?? '').split(' ');
  const name = SETTINGS[key] ?? 'Réglage des droits';
  return `${name} : ${STATES[state] ?? 'modifié'}`;
}

/** The API writes "guardian gadia <provider>", or "pupil closed" */
function describeSpace(detail: string | null) {
  const [role, ...ways] = (detail ?? '').split(' ');
  const name = (SPACE_NAMES as Record<string, string>)[role] ?? 'inconnu';
  return ways.includes('closed')
    ? `Espace ${name} fermé`
    : `Connexion à l’espace ${name} modifiée`;
}

const DAY = String.raw`\d{4}-\d{2}-\d{2}`;
const TEACHING = new RegExp(`^(.*) \\| (${DAY})(?: / (${DAY}))?$`);

const isRealDay = (day: string) => !Number.isNaN(Date.parse(day));

/**
 * ": EPS | 2de A, du 3 mars 2027 au 21 mars 2027", from "EPS | 2de A | 2027-03-03 / 2027-03-21".
 * The names are shown as they are: they can hold any sign. A detail of another shape is shown
 * whole, because one line must never stop the log.
 */
function describeTeaching(detail: string | null) {
  if (!detail) return '';
  const [, names, from, until] = TEACHING.exec(detail) ?? [];
  if (!names || ![from, until ?? from].every(isRealDay)) return ` : ${detail}`;
  const period = until
    ? `du ${formatDay(from)} au ${formatDay(until)}`
    : `à partir du ${formatDay(from)}`;
  return ` : ${names}, ${period}`;
}

/** ": Anglais | 2de B, le 9 mars 2027", from "Anglais | 2de B | 2027-03-09" */
function describeSubstitute(detail: string | null) {
  if (!detail) return '';
  const [, names, day] = new RegExp(`^(.*) \\| (${DAY})$`).exec(detail) ?? [];
  return names && isRealDay(day)
    ? ` : ${names}, le ${formatDay(day)}`
    : ` : ${detail}`;
}

const ALERT_PARTS: Record<string, string> = {
  name: 'nom',
  heading: 'consigne',
  text: 'phrase',
  icon: 'icône',
  color: 'couleur',
  minutes: 'durée',
  displays: 'écrans',
};

function readAlert(text: string): Record<string, unknown> | null {
  try {
    return JSON.parse(text) as Record<string, unknown> | null;
  } catch {
    return null;
  }
}

const writeValue = (value: unknown) =>
  `« ${Array.isArray(value) ? value.join(', ') : (value ?? '')} »`;

const POWERS: Record<string, string> = {
  on: 'Écrans allumés à la main',
  off: 'Écrans éteints à la main',
  auto: 'Écrans rendus à leurs horaires',
};

/** The API writes "off → Hall, Annexe" */
function describePowerChange(detail: string | null) {
  const [power, names] = (detail ?? '').split(' → ');
  return `${POWERS[power] ?? 'Écrans modifiés'} : ${names}`;
}

/**
 * Former and new values of an alert, only for what is different. The API writes both, in JSON,
 * around an arrow.
 */
export function describeAlertChange(detail: string | null) {
  const [former, next] = (detail ?? '').split(' → ').map(readAlert);
  const name = String(next?.['name'] ?? former?.['name'] ?? '');
  if (!former) return `Alerte « ${name} » ajoutée`;
  if (!next) return `Alerte « ${name} » supprimée`;
  const changes = Object.entries(ALERT_PARTS)
    .filter(
      ([key]) => JSON.stringify(former[key]) !== JSON.stringify(next[key]),
    )
    .map(
      ([key, label]) =>
        `${label} ${writeValue(former[key])} devenu ${writeValue(next[key])}`,
    );
  return [`Alerte « ${name} » modifiée`, ...changes].join(', ');
}

/**
 * What happened, about a person whose name is given. A kind added to the API does not compile
 * until it has a sentence here.
 */
const EVENTS: Record<Kind, (name: string, detail: string | null) => string> = {
  signed_in: (name) => `Connexion ${of(name)}`,
  sign_in_failed: (name) => `Connexion refusée à ${name}`,
  sign_in_blocked: (name) =>
    `Connexion ${of(name)} bloquée après trop de tentatives`,
  signed_out: (name) => `Déconnexion ${of(name)}`,
  code_issued: (name) => `Code d’activation créé pour ${name}`,
  code_refused: (name) => `Code d’activation refusé à ${name}`,
  activated: (name) => `Compte ${of(name)} activé`,
  account_disabled: (name) => `Compte ${of(name)} désactivé`,
  account_enabled: (name) => `Compte ${of(name)} réactivé`,
  confidentiality_changed: (name, detail) =>
    `Coordonnées ${of(name)} ${detail === 'on' ? 'rendues confidentielles' : 'qui ne sont plus confidentielles'}`,
  guardian_access_changed: (name, detail) =>
    `Accès ${of(name)}, responsable d’un élève : ${GUARDIAN_ACCESS[detail ?? ''] ?? 'modifié'}`,
  role_given: (name, detail) => `Rôle ${roleOf(detail)} donné à ${name}`,
  role_ended: (name, detail) => `Rôle ${roleOf(detail)} terminé pour ${name}`,
  password_changed: (name) => `Mot de passe ${of(name)} changé`,
  password_refused: (name) => `Mot de passe actuel refusé à ${name}`,
  password_link_sent: (name) => `Lien de mot de passe envoyé à ${name}`,
  password_reset: (name) => `Mot de passe ${of(name)} changé avec un lien`,
  recovery_email_changed: (name, detail) =>
    `Adresse de récupération ${of(name)} ${detail === 'removed' ? 'retirée' : 'enregistrée'}`,
  second_step_abandoned: (name) =>
    `Mot de passe ${of(name)} accepté, sans le code de vérification ensuite`,
  calendar_opened: (name) => `Adresse d’agenda ${of(name)} créée`,
  calendar_removed: (name) => `Adresse d’agenda ${of(name)} supprimée`,
  sessions_closed: (name) => `Appareils ${of(name)} déconnectés`,
  mfa_added: (name) => `Double authentification ${of(name)} activée`,
  mfa_removed: (name) => `Double authentification ${of(name)} retirée`,
  mfa_refused: (name) => `Code de vérification refusé à ${name}`,
  backup_codes_renewed: (name) => `Codes de secours ${of(name)} renouvelés`,
  backup_code_used: (name) => `Code de secours utilisé par ${name}`,
  right_lent: (name) => `Droits prêtés à ${name}`,
  right_returned: (name) => `Droits prêtés à ${name}, puis repris`,
  provider_linked: (name, detail) => `Compte ${of(name)} relié à ${detail}`,
  provider_unlinked: (name, detail) => `Lien ${of(name)} avec ${detail} retiré`,
  provider_signed_out: (name, detail) =>
    `Déconnexion ${of(name)}, demandée par ${detail}`,
  identity_provider_changed: (_name, detail) => `ENT « ${detail} » modifié`,
  sign_in_methods_changed: (_name, detail) => describeSpace(detail),
  setting_changed: (_name, detail) => describeSetting(detail),
  school_changed: (_name, detail) =>
    detail === 'logo'
      ? 'Logo de l’établissement changé'
      : 'Nom de l’établissement changé',
  substitute_named: (name, detail) =>
    `Remplacement confié à ${name}${describeSubstitute(detail)}`,
  teaching_given: (name, detail) =>
    `Enseignement donné à ${name}${describeTeaching(detail)}`,
  teaching_changed: (name, detail) =>
    `Enseignement ${of(name)} modifié${describeTeaching(detail)}`,
  teaching_ended: (name, detail) =>
    `Enseignement ${of(name)} terminé${describeTeaching(detail)}`,
  display_linked: (_name, detail) => `Écran « ${detail} » relié`,
  display_changed: (_name, detail) =>
    detail === 'image'
      ? 'Image ajoutée pour les écrans'
      : `Écran « ${detail} » modifié`,
  display_switched: (_name, detail) => describePowerChange(detail),
  display_removed: (_name, detail) => `Écran « ${detail} » retiré`,
  display_message_written: (_name, detail) =>
    `Message « ${detail} » écrit pour les écrans`,
  display_message_stopped: (_name, detail) =>
    `Message « ${detail} » arrêté sur les écrans`,
  alert_started: (_name, detail) => `Alerte « ${detail} » déclenchée`,
  alert_replaced: (_name, detail) => {
    const [former, next] = (detail ?? '').split(' → ');
    return `Alerte « ${former} » remplacée par « ${next} »`;
  },
  alert_ended: (_name, detail) => `Alerte « ${detail} » terminée`,
  alert_model_changed: (_name, detail) => describeAlertChange(detail),
};

/** Recorded by Gadia itself, not by somebody who works on the server */
const AUTOMATIC: SecurityEvent['kind'][] = [
  'password_link_sent',
  'second_step_abandoned',
  'provider_signed_out',
];

/** Nobody is behind a login that does not exist */
const UNKNOWN_LOGIN = 'un identifiant inconnu';

export function describeEvent(event: SecurityEvent) {
  const { kind, person, actor, detail, address, userAgent } = event;
  const text = EVENTS[kind](person ? inside(person) : UNKNOWN_LOGIN, detail);
  if (actor && actor.id !== person?.id) return `${text}, par ${inside(actor)}`;
  const isFromServer =
    !actor && !address && !userAgent && !AUTOMATIC.includes(kind);
  return isFromServer ? `${text}, depuis le serveur` : text;
}

/** What a right shows or changes, about somebody or something */
const PARTS: Record<Action, string> = {
  'pupil.identity': 'le nom, la classe et les groupes',
  'pupil.record': 'les coordonnées',
  'pupil.guardians': 'les responsables',
  'person.update': 'la fiche',
  'family_account.manage': 'le compte',
  'staff.manage': 'le rôle',
  'log.read': 'le journal',
  'school.update': 'le nom ou le logo de l’établissement',
  'rights.adjust': 'les réglages des droits',
  'sign_in.adjust': 'les moyens de connexion',
  'pupil.enrol': 'les inscriptions',
  'placement.prepare': 'les demandes pour séparer ou réunir des élèves',
  'form.manage': 'les questionnaires papier',
  'class.manage': 'les classes et les enseignements',
  'structure.view': 'l’année, les matières ou les salles',
  'import.run': 'les imports',
  'structure.manage': 'l’année, les matières ou les salles',
  'timetable.view': 'l’emploi du temps',
  'timetable.build': 'les contraintes de l’emploi du temps',
  'pupil.timetable': 'l’emploi du temps',
  'timetable.change': 'les cours du jour',
  'lesson.note': 'le mot d’un cours',
  'lesson.room': 'la salle d’un cours',
  'lesson.take': 'un cours proposé à plusieurs professeurs',
  'room.book': 'les réservations',
  'attendance.call': 'l’appel d’un cours',
  'attendance.correct': 'l’appel d’un cours passé',
  'attendance.day': 'les absents du jour',
  'attendance.class': 'les absences d’une classe',
  'attendance.handle': 'les absences',
  'attendance.study': 'l’appel en permanence ou les sorties',
  'attendance.settings': 'les réglages de l’appel et des absences',
  'absence.follow': 'les absences',
  'absence.justify': 'les messages d’absence',
  'absence.reason': 'le motif d’une absence',
  'record.write': 'le suivi',
  'record.handle': 'le suivi',
  'record.class': 'le suivi d’une classe',
  'record.follow': 'le carnet',
  'record.sign': 'la signature du carnet',
  'sanction.pronounce': 'une sanction',
  'detention.watch': 'les retenues',
  'support.manage': 'les aménagements',
  'support.apply': 'les aménagements',
  'photo.view': 'la photo',
  'photo.change': 'la photo',
  'photo.import': 'la photo',
  'photo.allow': 'l’autorisation de la photo',
  'display.manage': 'les écrans d’information',
  'display.write': 'les messages des écrans',
  'alert.start': 'le déclenchement d’une alerte',
  'alert.end': 'la fin d’une alerte',
  'alert.manage': 'les réglages des alertes',
};

const LISTS: Partial<Record<Action, string>> = {
  'pupil.identity': 'la liste des classes et des groupes',
  'family_account.manage': 'la liste des personnes',
  'staff.manage': 'la liste du personnel',
  'pupil.enrol': 'la liste des élèves sans classe',
  'placement.prepare': 'les élèves à séparer ou à réunir',
  'form.manage': 'les questionnaires papier et leurs réponses',
  'class.manage': 'la liste des enseignements ou des professeurs',
  'record.write': 'son propre suivi des élèves',
  'record.handle': 'la liste des incidents, des punitions ou du carnet',
  'record.class': 'le suivi d’une classe',
  'record.follow': 'le carnet',
  'detention.watch': 'la liste des retenues',
  'support.manage': 'la liste des aménagements',
  'support.apply': 'les aménagements de ses élèves',
  'photo.view': 'le trombinoscope du personnel',
  'photo.change': 'l’autorisation de photos d’élèves',
  'photo.import': 'la liste des personnes pour leurs photos',
};

function describeTarget(access: Access) {
  const { action, targetKind, targetPerson } = access;
  const { targetGroup, targetCourse, targetTimetable } = access;
  const part = PARTS[action];
  if (targetKind === 'alerts') return 'les alertes de l’accueil';
  const isAboutPupil = action === 'attendance.handle' && targetPerson;
  if (
    action === 'absence.reason' ||
    (action.startsWith('attendance.') && !isAboutPupil)
  )
    return part;
  if (targetKind === 'pupil_document' && targetPerson)
    return `un justificatif ${of(inside(targetPerson))}`;
  if (targetKind === 'withdrawn_message') return 'un message d’absence retiré';
  if (targetKind === 'incident') return 'un incident';
  if (targetKind === 'absence') return 'une absence ou une sortie';
  if (targetKind === 'booking') return 'une réservation ou une salle fermée';
  if (targetKind === 'lesson') return 'un cours du jour';
  if (targetKind === 'import') return 'un import de fichiers';
  if (targetKind === 'list') return LISTS[action] ?? 'une liste';
  if (targetKind === 'timetable')
    return targetTimetable
      ? `l’emploi du temps « ${targetTimetable} »`
      : 'un emploi du temps supprimé';
  if (targetKind === 'course')
    return targetCourse
      ? `l’enseignement ${targetCourse}`
      : 'un enseignement supprimé';
  if (targetKind === 'group' && action === 'class.manage')
    return targetGroup
      ? `la classe ou le groupe ${targetGroup}`
      : 'une classe ou un groupe supprimé';
  if (targetKind === 'group')
    return `${part} des élèves ${targetGroup ? `de ${targetGroup}` : 'd’un groupe supprimé'}`;
  return targetPerson ? `${part} ${of(inside(targetPerson))}` : part;
}

/** "Jade Brun, au nom de Karim Picard, a consulté les coordonnées de Léa Martin" */
export function describeAccess(access: Access) {
  const { person, lentBy, isRefused, isChange, exportedRows } = access;
  const who = lentBy
    ? `${inside(person)}, au nom ${of(inside(lentBy))},`
    : inside(person);
  if (exportedRows !== null)
    return capitalised(
      `${who} a exporté ${describeTarget(access)} (${counted(exportedRows, 'ligne')})`,
    );
  const verb = isChange ? 'a modifié' : 'a consulté';
  const did = isRefused ? 'n’a pas eu le droit d’ouvrir ou de modifier' : verb;
  return capitalised(`${who} ${did} ${describeTarget(access)}`);
}
