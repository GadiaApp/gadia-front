import { ApiFailure } from './api-client';

const UNKNOWN = 'Une erreur est survenue. Réessayez.';
const UNREACHABLE =
  'Gadia ne répond pas. Vérifiez votre connexion, puis réessayez.';

const TEXTS: Record<string, string> = {
  E_WRONG_CREDENTIALS: 'Identifiant ou mot de passe incorrect.',
  E_WRONG_CODE:
    'Identifiant ou code incorrect. Si le code a expiré, demandez-en un autre.',
  E_WRONG_LINK_PROOF:
    'L’identifiant et le code, ou le mot de passe, ne vont pas ensemble. Vérifiez les deux.',
  E_DEVICE_TOO_LATE:
    'Il est trop tard pour changer votre réponse. Déconnectez-vous en partant.',
  E_CODE_EXPIRED:
    'Ce code n’est plus valable. Demandez-en un nouveau au secrétariat.',
  E_SPACE_CLOSED:
    'Votre espace ne s’ouvre plus de cette façon. Revenez à la page de connexion.',
  E_PASSWORD_NOT_ALLOWED:
    'Votre établissement ouvre votre espace seulement avec l’ENT : un mot de passe Gadia n’y servirait à rien. Gardez votre code pour relier votre compte.',
  E_PROVIDER_NOT_FOUND: 'Cet ENT n’existe plus. Rechargez la page.',
  E_PROVIDER_UNKNOWN:
    'Un des ENT choisis vient d’être désactivé. Relisez vos choix, puis recommencez.',
  E_PROVIDER_EXISTS: 'Un autre ENT a déjà cette adresse.',
  E_PROVIDER_LINKED:
    'Des comptes sont déjà reliés par cette adresse. Pour en changer, ajoutez un autre ENT.',
  E_SECRET_NEEDED: 'L’adresse a changé : collez le secret de nouveau.',
  E_ONLY_WAY_IN:
    'Un espace s’ouvre seulement avec cet ENT. Choisissez d’abord ce qu’il devient.',
  E_ADMIN_NEEDS_GADIA: 'L’administrateur garde toujours son compte Gadia.',
  E_WRONG_SECOND_STEP:
    'Ce code est incorrect ou a déjà servi. Attendez le suivant.',
  E_WRONG_EMAIL_CODE:
    'Ce code est incorrect ou a expiré. Vérifiez-le, ou demandez-en un autre.',
  E_MAIL_UNSET: 'Votre établissement n’envoie plus d’e-mails pour le moment.',
  E_MFA_MISSING: 'La double authentification n’est pas activée.',
  E_RIGHT_MISSING:
    'Vous n’avez plus ce droit. Le menu montre ce que vous pouvez faire.',
  E_PERSON_NOT_FOUND: 'Cette personne n’existe pas, ou vous ne la voyez plus.',
  E_GROUP_NOT_FOUND: 'Cette classe n’existe pas, ou vous ne la voyez plus.',
  E_STAFF_ACCOUNT:
    'Seul un administrateur gère les comptes de ceux qui travaillent ici.',
  E_OUT_OF_SCOPE:
    'Ce compte montre aussi un élève que vous ne suivez pas. Demandez à la direction.',
  E_OWN_FAMILY:
    'C’est vous ou votre famille : demandez à un collègue de le faire.',
  E_ACCOUNT_DISABLED:
    'Ce compte est désactivé. Réactivez-le avant de créer un code.',
  E_ACCOUNT_NOT_FOUND: 'Cette personne n’a pas de compte.',
  E_PUPIL_NOT_FOUND: 'Cet élève n’existe pas, ou vous ne le voyez plus.',
  E_LAST_ADMIN:
    'C’est le dernier administrateur : nommez-en un autre avant de continuer.',
  E_LINK_OVERLAP:
    'Cette personne est déjà responsable, ou un changement est déjà prévu plus tard.',
  E_CALENDAR_NOT_FOUND:
    'Cette adresse n’existe plus, ou cet emploi du temps n’est plus le vôtre.',
  E_LINK_NOT_FOUND: 'Cette personne n’est plus responsable de cet élève.',
  E_LINK_SELF: 'Un élève ne peut pas être son propre responsable.',
  E_LINK_DATES: 'Cette date est déjà passée.',
  E_BIRTH_DATE: 'Seul un élève a une date de naissance.',
  E_NATIONAL_NUMBER_TAKEN:
    'Un autre élève a déjà cet INE. Vérifiez le numéro, ou cherchez une fiche en double.',
  E_BIRTH_DATE_INVALID: 'La date de naissance doit être passée.',
  E_PUPIL_ELSEWHERE:
    'Un élève que vous ne suivez pas porte déjà ce nom. Demandez à la direction de vérifier, puis de l’ajouter.',
  E_PERSON_CHOICE: 'Choisissez une personne, ou créez-en une nouvelle.',
  E_ROLE_LEVELS: 'Seule la vie scolaire peut être limitée à des niveaux.',
  E_RIGHT_NOT_OWNED:
    'Vous n’aurez pas ce droit à cette date : vous ne pouvez pas le prêter.',
  E_RIGHT_NOT_LENDABLE: 'Ce droit ne se prête pas.',
  E_BORROWER_REFUSED:
    'Cette personne ne travaillera pas ici à cette date. Choisissez un collègue.',
  E_LOAN_EXISTS:
    'Vous prêtez déjà un de ces droits à cette personne pendant ces dates.',
  E_DELEGATION_NOT_FOUND: 'Ce prêt est déjà terminé.',
  E_PHOTO_KIND:
    'Cette photo n’a pas pu être préparée. Essayez un autre fichier.',
  E_PHOTO_SIZE: 'Cette photo est trop lourde.',
  E_PHOTO_NOT_ALLOWED: 'La famille refuse la photo de cet élève.',
  E_IMAGE_KIND: 'Ce fichier n’est pas une image PNG, JPEG ou WebP.',
  E_IMAGE_SIZE: 'Cette image est trop lourde : 1 Mo au plus.',
  E_SETTING_NOT_FOUND: 'Ce réglage n’existe plus. Rechargez la page.',
  E_SITE_REQUIRED:
    'Votre établissement a plusieurs sites : choisissez celui de la salle.',
  E_NAME_TAKEN: 'Ce nom est déjà pris.',
  E_PART_REFUSED:
    'Cette matière ne peut pas faire partie de l’autre : elle est déjà choisie seule, ou liée ailleurs.',
  E_ORIENTATION_DECIDED:
    'Le conseil a déjà décidé pour un de ces élèves. Changez d’abord la décision.',
  E_TRAINING_WITHOUT_ELECTIVES:
    'Un de ces élèves est dans une formation sans choix de spécialités. Changez d’abord sa formation.',
  E_CODE_TAKEN: 'Une autre matière a déjà ce code national.',
  E_PERSON_HAS_MEASURE:
    'Un élève puni ou sanctionné pour cet incident doit y rester.',
  E_INCIDENT_NOT_FOUND: 'Cet incident n’existe pas, ou vous ne le voyez plus.',
  E_INCIDENT_KIND:
    'Ce type d’incident n’est plus proposé. Choisissez-en un autre.',
  E_MEASURE_NOT_FOUND:
    'Cette punition ou sanction n’existe plus, ou vous ne pouvez pas la changer.',
  E_MEASURE_INVALID:
    'Il manque une information, ou une date ne va pas. Vérifiez les champs.',
  E_MEASURE_STATE:
    'Quelqu’un a déjà décidé ou annulé cette mesure. Rechargez la page.',
  E_NAMES_PUPIL:
    'Ce texte nomme un autre élève de l’incident, et la famille le lirait. Retirez son nom.',
  E_PUPIL_BUSY: 'L’élève a déjà un cours ou une retenue à cette heure.',
  E_DETENTION_ROOM:
    'Cette salle est occupée, réservée ou fermée à cette heure.',
  E_SUPERVISOR_BUSY:
    'La personne qui surveille a cours ou est demandée ailleurs à cette heure.',
  E_ENTRY_NOT_FOUND: 'Ce mot n’existe plus, ou vous ne pouvez pas le changer.',
  E_ALREADY_SHOWN:
    'La famille peut déjà le lire. Seule la vie scolaire peut encore le changer.',
  E_PLAN_NOT_FOUND:
    'Ces aménagements n’existent plus, ou vous ne les voyez plus.',
  E_CHANGED_MEANWHILE:
    'Quelqu’un vient de changer ces informations. Rechargez la page.',
  E_IN_USE:
    'Des élèves, des enseignements ou l’historique s’en servent encore.',
  E_YEARS_OVERLAP:
    'Une autre année scolaire couvre déjà une partie de ces dates.',
  E_TERMS_OVERLAP: 'Deux périodes se chevauchent. Corrigez leurs dates.',
  E_OFFICIAL_CALENDAR_UNREACHABLE:
    'Le calendrier officiel ne répond pas. Réessayez plus tard, ou ajoutez les dates vous-même.',
  E_YEAR_STARTED: 'Cette année a déjà commencé : elle ne peut plus être vidée.',
  E_YEAR_HAS_TIMETABLE:
    'Cette année a déjà un emploi du temps. Supprimez-le d’abord, brouillons compris.',
  E_YEAR_OVER: 'Cette année est terminée : plus rien ne peut y changer.',
  E_OUT_OF_YEAR: 'Cette date est en dehors de l’année scolaire.',
  E_INVALID_PERIOD: 'Le dernier jour est avant le premier.',
  E_REFERENCE_NOT_FOUND:
    'Un des éléments choisis n’existe plus. Rechargez la page.',
  E_STRUCTURE_NOT_FOUND: 'Cet élément n’existe plus. Rechargez la page.',
  E_TEACHER_REFUSED:
    'Une de ces personnes ne peut pas enseigner ici. Choisissez quelqu’un d’autre.',
  E_TEACHING_OVERLAP: 'La même personne apparaît deux fois aux mêmes dates.',
  E_LASTING_GAIN:
    'Un droit prêté ne permet pas ce changement : vous garderiez l’accès à des élèves après le prêt.',
  E_LAST_ENROLMENT:
    'Cet élève n’aurait plus ni classe ni groupe. Inscrivez-le d’abord ailleurs.',
  E_DEPARTURE_AHEAD:
    'Le départ de cet élève est prévu. Annulez-le avant de lui donner une classe.',
  E_NOT_DRAFT:
    'Cette version est déjà publiée ou archivée. Préparez une nouvelle version pour la changer.',
  E_INVALID_PLACE:
    'Cette séance ne peut pas aller là : les horaires ont changé, ou des séances liées doivent bouger avec elle.',
  E_LESSON_LOCKED:
    'Une de ces séances est verrouillée. Déverrouillez-la d’abord.',
  E_NOT_PLACED: 'Placez cette séance avant de la verrouiller.',
  E_TOO_MANY_LESSONS: 'Cet emploi du temps a déjà trop de séances.',
  E_LESSON_NOT_FOUND:
    'Ce cours n’existe plus, ou vous ne le suivez pas. Rechargez la page.',
  E_LESSON_BEGUN: 'Ce cours a déjà commencé : il ne peut plus changer.',
  E_LESSON_CANCELLED:
    'Ce cours est annulé. Revenez d’abord au cours normal pour le changer.',
  E_ROOM_TYPE:
    'La salle de ce cours est décidée par l’établissement : vous ne pouvez pas la choisir.',
  E_CATALOGUE_UNAVAILABLE:
    'La liste des réseaux ne répond pas. Réessayez dans quelques minutes.',
  E_NETWORK_NOT_FOUND: 'Ce réseau n’existe plus. Rechargez la page.',
  E_NETWORK_KNOWN: 'Ce réseau est déjà suivi.',
  E_TOO_MANY_NETWORKS: 'Trois réseaux sont déjà suivis. Retirez-en un.',
  E_STATION_NOT_FOUND: 'Un de ces arrêts n’existe plus. Rechargez la page.',
  E_TOO_MANY_STATIONS: 'Six arrêts sont déjà choisis. Retirez-en un.',
  E_WEATHER_MISSING: 'La météo n’est pas disponible sur ce serveur.',
  E_TOWN_NOT_FOUND: 'Cette commune n’existe pas.',
  E_TOWNS_UNAVAILABLE:
    'La liste des communes ne répond pas. Réessayez dans quelques minutes.',
  E_OFFERS_OFF:
    'Votre établissement ne propose plus les remplacements aux professeurs.',
  E_OFFER_NOT_FOUND: 'Cette proposition n’est plus pour vous.',
  E_OFFER_TAKEN: 'Un collègue vient de prendre ce cours.',
  E_OFFER_GONE: 'Ce cours a changé depuis : la proposition ne vaut plus.',
  E_LESSON_CLASH:
    'Ce n’est plus possible : un professeur, une classe ou une salle vient d’être pris à cette heure.',
  E_LESSON_CALLED:
    'L’appel de ce cours est commencé : il ne peut plus être annulé ni déplacé.',
  E_LESSON_NOT_BEGUN: 'L’appel s’ouvre au début du cours.',
  E_ROLL_CALL_PARTIAL:
    'Vous ne suivez pas tous les élèves de ce cours : le professeur termine l’appel.',
  E_ARRIVAL_INVALID: 'Cette heure ne tombe pas pendant l’absence. Vérifiez-la.',
  E_ATTENDANCE_INVALID:
    'Un retard ou une sortie dépasse la durée du cours. Corrigez-le, puis réessayez.',
  E_ROLL_CALL_FINISHED:
    'L’appel de ce cours est déjà fait, et sa journée est finie : seule la vie scolaire peut le corriger.',
  E_ROLL_CALL_TOO_LATE:
    'Il arrive plus de sept jours après le cours, ou ce cours n’est plus le vôtre.',
  E_ROLL_CALL_OTHER_DAY:
    'Cet appel n’a pas été fait le jour du cours, ou la date de cet appareil était fausse.',
  E_OTHER_PERSON: 'Une autre personne est connectée. Rechargez la page.',
  E_UNAVAILABLE:
    'Gadia n’est pas disponible pour le moment. Réessayez dans quelques minutes.',
  E_SENDING_KNOWN: 'Cet envoi a déjà servi. Rechargez la page.',
  E_NOTHING_TO_RESTORE: 'Ce cours est déjà normal.',
  E_ABSENCE_NOT_FOUND: 'Cette absence n’existe plus. Rechargez la page.',
  E_ABSENCE_CHANGED:
    'Un collègue ou un appel vient de changer une de ces absences. Relisez-la, puis recommencez.',
  E_ABSENCE_REASON_MISSING:
    'Une absence acceptée a besoin d’un motif. Choisissez-en un.',
  E_ABSENCE_REASON_REFUSED:
    'Ce motif n’est plus proposé. Choisissez-en un autre.',
  E_ABSENCE_DECIDED:
    'L’établissement a déjà répondu pour cette absence. Pour la changer, contactez la vie scolaire.',
  E_STATEMENT_NOT_FOUND: 'Ce message n’existe plus. Rechargez la page.',
  E_DOCUMENT_KIND: 'Envoyez une photo ou un PDF. Ce fichier n’en est pas un.',
  E_DOCUMENT_SIZE: 'Ce fichier est trop lourd : 10 Mo au plus.',
  E_DOCUMENT_KNOWN: 'Ce message a déjà un document.',
  E_DOCUMENTS_FULL:
    'Vous avez déjà envoyé beaucoup de documents. Donnez celui-ci à la vie scolaire.',
  E_LETTER_INCOMPLETE: 'Il manque une information pour écrire ce courrier.',
  E_LETTER_NOT_FOUND: 'Ce courrier n’existe pas, ou vous n’y avez pas accès.',
  E_EXEMPTION_OVERLAP:
    'Cet élève est déjà dispensé de cette matière pendant ces dates.',
  E_RECIPIENTS_CHANGED:
    'La liste des responsables vient de changer. Relisez-la, puis recommencez.',
  E_BOOKING_CLASH:
    'La salle ou le matériel est déjà pris à cette heure, par un cours ou par une réservation.',
  E_BOOKING_NOT_FOUND: 'Cette réservation n’existe plus, ou n’est pas à vous.',
  E_BOOKING_PERIOD:
    'Ces heures ne conviennent pas : une réservation tient en un jour, et n’est pas déjà passée.',
  E_ABSENCE_OVERLAP: 'Une absence est déjà notée pendant ces dates.',
  E_ABSENCE_PERIOD:
    'Ces dates ne conviennent pas : la fin vient après le début, dans l’année scolaire.',
  E_INVALID_SLOTS:
    'Deux horaires du même jour se chevauchent. Corrigez leurs heures.',
  E_LESSONS_TOO_FINE:
    'Des séances durent une partie d’une heure de cours, comme 1 h 30. Changez d’abord leur durée dans « Séances ».',
  E_HOURS_USED_BY_LESSONS:
    'Des emplois du temps se servent des anciens horaires. Demandez à une personne qui les construit de faire ce changement.',
  E_INVALID_RULE:
    'Ce lien contredit un autre lien, ou relie deux fois la même séance.',
  E_TIMETABLE_OVER:
    'Le dernier jour de cette version est passé. Changez ses dates.',
  E_LESSONS_AFTERWARDS:
    'La version en place se termine après celle-ci : la fin de l’année n’aurait plus de cours. Reculez le dernier jour.',
  E_WEEKS_MISSING:
    'Des séances ont lieu une semaine sur deux, mais toutes les semaines n’ont pas encore leur lettre, A ou B.',
  E_WISH_EXISTS: 'Ces deux élèves ont déjà une demande. Modifiez-la plutôt.',
  E_CLASSES_BLOCKED:
    'Il faut au moins une classe et un élève à ce niveau pour commencer.',
  E_ELECTIVES_BLOCKED:
    'Il manque un vœu ou un réglage pour faire ces groupes. Rechargez la page.',
  E_SIZES_REFUSED: 'Un minimum dépasse son maximum.',
  E_GROUP_NOT_EMPTY:
    'Ce groupe a des élèves. Donnez-leur d’abord une autre place.',
  E_MOVE_REFUSED:
    'Cette place n’est plus possible : le groupe est complet, ou un cours a lieu à la même heure.',
  E_SOLVER_MISSING: 'Le calcul automatique n’est pas réglé sur ce serveur.',
  E_SOLVER_UNREACHABLE:
    'Le calcul automatique ne répond pas. Réessayez dans quelques minutes.',
  E_SOLVER_KEY_REFUSED:
    'La clé du calcul automatique est refusée. La personne qui gère le serveur doit la vérifier.',
  E_SOLVER_BUSY:
    'Le calcul automatique a trop de demandes. Réessayez dans quelques minutes.',
  E_SOLVER_INCOMPATIBLE:
    'Gadia et le calcul automatique n’ont pas la même version. La personne qui gère le serveur doit mettre Gadia à jour.',
  E_SOLVER_REFUSED:
    'Le calcul automatique refuse ces données. Prévenez la personne qui gère le serveur.',
  E_INVALID_GRID:
    'La réponse du calcul automatique ne respecte pas les règles. Gadia l’a refusée.',
  E_CALCULATION_OPEN:
    'Un autre calcul est déjà en cours. Attendez sa fin, ou arrêtez-le.',
  E_CALCULATION_CLOSED:
    'Ce calcul est déjà terminé, accepté ou abandonné. Rechargez la page.',
  E_CALCULATION_BLOCKED:
    'Il manque quelque chose pour lancer le calcul. Le contrôle dit quoi.',
  E_CONFLICTS_LEFT: 'Il reste des conflits à corriger ou à accepter.',
  E_DISPLAY_CODE:
    'Ce code n’est pas le bon, ou il a changé. Recopiez celui que l’écran montre maintenant.',
  E_DISPLAY_NOT_FOUND: 'Un de ces écrans a été retiré. Rechargez la page.',
  E_DISPLAY_CONTENT:
    'Cet écran ne peut pas montrer cela. Vérifiez les panneaux et leurs réglages.',
  E_DISPLAY_ABSENCES:
    'Seule la direction peut afficher les professeurs absents.',
  E_DISPLAY_MESSAGE_NOT_FOUND: 'Ce message n’existe plus.',
  E_DISPLAY_MESSAGE_OVER: 'Ce message est déjà terminé.',
  E_DISPLAY_MESSAGE_DATES:
    'La fin du message doit être après son début, et ne pas être passée.',
  E_DISPLAY_IMAGE_SIZE: 'Cette image est trop lourde : 5 Mo au plus.',
  E_ALERT_RUNNING:
    'Une alerte est en cours. Il faut y mettre fin avant de continuer.',
  E_ALERT_DRILL_REFUSED: 'Un exercice ne peut pas remplacer une vraie alerte.',
  E_ALERT_NOT_FOUND: 'Cette alerte est déjà terminée, ou n’existe plus.',
  E_ALERT_WITHOUT_DISPLAY:
    'Aucun écran n’est choisi pour cette alerte. La direction doit d’abord la régler.',
  E_ALERT_SETTING_FIXED: 'Ce réglage ne peut pas changer.',
  E_WRONG_ORIGIN:
    'Gadia est ouvert à une adresse inhabituelle. Utilisez l’adresse donnée par votre établissement.',
};

export const WRONG_BACKUP_CODE =
  'Ce code de secours est incorrect ou a déjà servi. Vérifiez-le, ou utilisez-en un autre.';

const PASSWORD_RULES: Record<string, string> = {
  too_short: 'Ce mot de passe est trop court. Il faut 12 caractères au moins.',
  too_long: 'Ce mot de passe est trop long. Il faut 128 caractères au plus.',
  too_common: 'Ce mot de passe est trop courant. Choisissez-en un autre.',
  contains_name:
    'Ce mot de passe contient votre nom ou votre identifiant. Choisissez-en un autre.',
};

const FIELD_NAMES: Record<string, string> = {
  firstName: 'prénom',
  lastName: 'nom de famille',
  usageName: 'nom d’usage',
  birthDate: 'date de naissance',
  nationalNumber: 'INE, 10 chiffres ou lettres puis une lettre',
  birthPlace: 'lieu de naissance',
  staffNumber: 'NUMEN, 13 chiffres ou lettres',
  contactEmail: 'adresse e-mail',
  phone: 'téléphone',
  postalAddress: 'adresse postale',
  from: 'date',
  until: 'dernier jour',
  on: 'date',
  name: 'nom',
  issuer: 'adresse de l’ENT, qui commence par https://',
  clientId: 'identifiant',
  clientSecret: 'secret',
  contactPhone: 'téléphone du secrétariat',
  contactHours: 'horaires du secrétariat',
  startsOn: 'premier jour',
  endsOn: 'dernier jour',
};

/** The path of a field can start with the object that holds it: "person.phone" */
function describeFields({ fields }: ApiFailure) {
  const names = fields.map(
    ({ field }) => FIELD_NAMES[field.split('.').at(-1)!],
  );
  const known = [...new Set(names.filter(Boolean))];
  return known.length ? `À corriger : ${known.join(', ')}.` : UNKNOWN;
}

const describeWait = (seconds: number) => {
  const minutes = Math.ceil(seconds / 60);
  const [count, unit] =
    minutes > 60 ? [Math.ceil(minutes / 60), 'heure'] : [minutes, 'minute'];
  return `${count}\u00a0${unit}${count > 1 ? 's' : ''}`;
};

/**
 * What happened and what to do, in French. The messages of the API are for developers.
 */
export function describeFailure(failure: ApiFailure): string {
  if (failure.kind === 'unreachable') return UNREACHABLE;
  if (failure.code === 'E_UNAVAILABLE') return TEXTS[failure.code];
  if (failure.retryAfter !== null)
    return `Trop de tentatives. Réessayez dans ${describeWait(failure.retryAfter)}.`;
  if (failure.code === 'VALIDATION_ERROR') return describeFields(failure);
  return TEXTS[failure.code] ?? UNKNOWN;
}

/**
 * Why the API would refuse a change, before it is tried. Null when it is allowed.
 */
export function describeBlock(code: string | null): string | null {
  if (code === null) return null;
  if (code === 'E_RIGHT_MISSING') return 'Vous n’avez pas ce droit.';
  return TEXTS[code] ?? UNKNOWN;
}

/**
 * Why a new password is refused, or null when it is for another reason.
 */
export function describePasswordProblem(failure: ApiFailure): string | null {
  if (failure.code !== 'E_WEAK_PASSWORD') return null;
  return PASSWORD_RULES[failure.fields[0]?.rule] ?? UNKNOWN;
}
