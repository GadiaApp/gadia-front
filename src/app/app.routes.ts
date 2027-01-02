import { Routes } from '@angular/router';
import { loadSheet } from '@gadia/aether-ui';
import attendance from '@gadia/aether-ui/attendance.css' with {
  loader: 'file',
};
import displays from '@gadia/aether-ui/displays.css' with { loader: 'file' };
import timetable from '@gadia/aether-ui/timetable.css' with { loader: 'file' };

import { abilityGuard, loanGuard } from '@core/abilities';
import { codeSheetsGuard } from '@core/code-sheets';
import { keptCodesGuard } from '@core/kept-codes';
import { unsavedGuard } from '@core/unsaved-work';
import {
  codeGuard,
  deviceGuard,
  setupGuard,
  signedInGuard,
  signedOutGuard,
  signInGuard,
} from '@core/session-guard';
import { passwordLinkGuard } from '@core/password-link';

/** A page of the timetable comes with the sheet of these parts of Aether */
async function withTimetable<T>(page: Promise<T>) {
  const [loaded] = await Promise.all([page, loadSheet(timetable)]);
  return loaded;
}

/** A roll call comes with the sheet of its parts */
async function withAttendance<T>(page: Promise<T>) {
  const [loaded] = await Promise.all([page, loadSheet(attendance)]);
  return loaded;
}

/** A page that draws displays comes with the sheet of their parts */
async function withDisplays<T>(page: Promise<T>) {
  const [loaded] = await Promise.all([page, loadSheet(displays)]);
  return loaded;
}

const SCHEDULE_PAGES = [
  { path: 'classes', kind: 'group', action: 'timetable.view' },
  { path: 'professeurs', kind: 'teacher', action: 'timetable.view' },
  { path: 'salles', kind: 'room', action: 'timetable.view' },
  { path: 'eleves', kind: 'pupil', action: 'pupil.timetable' },
];

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Accueil',
    canActivate: [signedInGuard],
    loadComponent: async () =>
      (await withTimetable(import('@features/home/home'))).Home,
  },
  {
    path: 'compte',
    title: 'Mon compte',
    canActivate: [signedInGuard],
    canDeactivate: [keptCodesGuard],
    loadComponent: async () =>
      (await import('@features/account/account')).AccountPage,
  },
  {
    path: 'connexion',
    title: 'Connexion',
    canActivate: [signInGuard],
    loadComponent: async () =>
      (await import('@features/sign-in/sign-in')).SignIn,
  },
  {
    path: 'relier',
    title: 'Relier mon compte',
    loadComponent: async () =>
      (await import('@features/link-account/link-account')).LinkAccount,
  },
  {
    path: 'appareil',
    title: 'Mon appareil',
    canActivate: [deviceGuard],
    loadComponent: async () =>
      (await import('@features/personal-device/personal-device'))
        .PersonalDevice,
  },
  {
    path: 'deconnexion',
    title: 'Déconnexion',
    canActivate: [signedOutGuard],
    loadComponent: async () =>
      (await import('@features/signed-out/signed-out')).SignedOut,
  },
  {
    path: 'verification',
    title: 'Vérification',
    canActivate: [codeGuard],
    loadComponent: async () =>
      (await import('@features/second-step/second-step')).SecondStep,
  },
  {
    path: 'double-authentification',
    title: 'Double authentification',
    canActivate: [setupGuard],
    canDeactivate: [keptCodesGuard],
    loadComponent: async () =>
      (await import('@features/mfa-setup/mfa-setup')).MfaSetup,
  },
  {
    path: 'activation',
    title: 'Activer mon compte',
    canActivate: [signedOutGuard],
    loadComponent: async () =>
      (await import('@features/activation/activation')).Activation,
  },
  {
    path: 'mot-de-passe-oublie',
    title: 'Mot de passe oublié',
    canActivate: [signedOutGuard],
    loadComponent: async () =>
      (await import('@features/forgotten-password/forgotten-password'))
        .ForgottenPassword,
  },
  {
    path: 'nouveau-mot-de-passe',
    title: 'Nouveau mot de passe',
    canActivate: [passwordLinkGuard],
    runGuardsAndResolvers: 'always',
    loadComponent: async () =>
      (await import('@features/new-password/new-password')).NewPassword,
  },
  {
    path: 'emploi-du-temps',
    title: 'Emploi du temps',
    canActivate: [signedInGuard],
    loadComponent: async () =>
      (await withTimetable(import('@features/timetable/my-timetable')))
        .MyTimetable,
  },
  {
    path: 'appel',
    title: 'Appel',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'attendance.call' },
    loadComponent: async () =>
      (await import('@features/roll-call/roll-calls-of-day')).RollCallsOfDay,
  },
  {
    path: 'appel/:id',
    title: 'Appel',
    canActivate: [signedInGuard, abilityGuard],
    canDeactivate: [unsavedGuard],
    data: { action: ['attendance.call', 'attendance.correct'] },
    loadComponent: async () =>
      (await withAttendance(import('@features/roll-call/roll-call')))
        .RollCallPage,
  },
  {
    path: 'mes-absences',
    title: 'Absences',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'absence.follow' },
    loadComponent: async () =>
      (await withAttendance(import('@features/family/family-absences')))
        .FamilyAbsences,
  },
  {
    path: 'absences',
    title: 'Absences et retards',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'attendance.day' },
    loadComponent: async () =>
      (await withAttendance(import('@features/absences/day'))).AbsencesOfDay,
  },
  {
    path: 'absences/eleves/:id',
    title: 'Absences d’un élève',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'attendance.handle' },
    loadComponent: async () =>
      (await withAttendance(import('@features/absences/pupil-history')))
        .PupilHistory,
  },
  {
    path: 'absences/regimes',
    title: 'Régimes et sorties',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'attendance.handle' },
    loadComponent: async () =>
      (await import('@features/absences/leave-rules')).LeaveRules,
  },
  {
    path: 'carnet',
    title: 'Carnet',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'record.follow' },
    loadComponent: async () =>
      (await withAttendance(import('@features/record/family-notebook')))
        .FamilyNotebook,
  },
  {
    path: 'suivi',
    title: 'Suivi des élèves',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'record.write' },
    loadComponent: async () =>
      (await withAttendance(import('@features/record/follow-up'))).FollowUp,
  },
  {
    path: 'suivi/incidents/:id',
    title: 'Incident',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'record.handle' },
    loadComponent: async () =>
      (await withAttendance(import('@features/record/incident-page')))
        .IncidentPage,
  },
  {
    path: 'suivi/eleves/:id',
    title: 'Dossier d’un élève',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'record.handle' },
    loadComponent: async () =>
      (await withAttendance(import('@features/record/pupil-record-page')))
        .PupilRecordPage,
  },
  {
    path: 'retenues',
    title: 'Retenues',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'detention.watch' },
    loadComponent: async () =>
      (await import('@features/record/detentions-page')).DetentionsPage,
  },
  {
    path: 'amenagements',
    title: 'Aménagements',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: ['support.apply', 'support.manage'] },
    loadComponent: async () =>
      (await import('@features/record/adjustments-page')).AdjustmentsPage,
  },
  {
    path: 'ma-classe/suivi',
    title: 'Suivi de ma classe',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'record.class' },
    loadComponent: async () =>
      (await withAttendance(import('@features/record/class-record')))
        .ClassRecord,
  },
  {
    path: 'permanence',
    title: 'Permanence et CDI',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'attendance.study' },
    loadComponent: async () =>
      (await import('@features/study/study-day')).StudyDayPage,
  },
  {
    path: 'permanence/:day/:start/:end/:where',
    title: 'Appel en permanence',
    canActivate: [signedInGuard, abilityGuard],
    canDeactivate: [unsavedGuard],
    data: { action: 'attendance.study' },
    loadComponent: async () =>
      (await withAttendance(import('@features/study/study-call')))
        .StudyCallPage,
  },
  {
    path: 'sorties',
    title: 'Sorties',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'attendance.study' },
    loadComponent: async () => (await import('@features/study/gate')).Gate,
  },
  {
    path: 'ma-classe/absences',
    title: 'Absences de ma classe',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'attendance.class' },
    loadComponent: async () =>
      (await withAttendance(import('@features/absences/class-week'))).ClassWeek,
  },
  {
    path: 'emploi-du-temps/ensemble',
    title: 'Vue d’ensemble',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'timetable.view' },
    loadComponent: async () =>
      (await withTimetable(import('@features/timetable/overview'))).Overview,
  },
  {
    path: 'emploi-du-temps/aujourd-hui',
    title: 'Aujourd’hui',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'timetable.change' },
    loadComponent: async () =>
      (await withTimetable(import('@features/today/today'))).Today,
  },
  {
    path: 'emploi-du-temps/aujourd-hui/reparer',
    title: 'Proposer d’autres heures',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'timetable.change' },
    loadComponent: async () =>
      (await withTimetable(import('@features/today/repair-day'))).RepairDayPage,
  },
  {
    path: 'emploi-du-temps/aujourd-hui/plusieurs',
    title: 'Annuler plusieurs cours',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'timetable.change' },
    loadComponent: async () =>
      (await withTimetable(import('@features/today/several'))).Several,
  },
  {
    path: 'reservations',
    title: 'Réservations',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'room.book' },
    loadComponent: async () =>
      (await withTimetable(import('@features/bookings/bookings'))).Bookings,
  },
  {
    path: 'emploi-du-temps/construire',
    title: 'Construire',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'timetable.build' },
    loadComponent: async () =>
      (await withTimetable(import('@features/building/build'))).Build,
  },
  {
    path: 'emploi-du-temps/construire/publier',
    title: 'Publier l’emploi du temps',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'timetable.build' },
    loadComponent: async () =>
      (await withTimetable(import('@features/building/publish'))).Publish,
  },
  {
    path: 'emploi-du-temps/construire/calcul',
    title: 'Calculer une grille',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'timetable.build' },
    loadComponent: async () =>
      (await withTimetable(import('@features/building/calculation')))
        .CalculationPage,
  },
  {
    path: 'emploi-du-temps/construire/calcul/comparer',
    title: 'Comparer les deux grilles',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'timetable.build' },
    loadComponent: async () =>
      (await withTimetable(import('@features/building/comparison')))
        .ComparisonPage,
  },
  {
    path: 'emploi-du-temps/seances',
    title: 'Séances',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'timetable.build' },
    loadComponent: async () =>
      (await withTimetable(import('@features/building/lessons'))).Lessons,
  },
  {
    path: 'emploi-du-temps/contraintes',
    title: 'Contraintes',
    canActivate: [signedInGuard, abilityGuard],
    canDeactivate: [unsavedGuard],
    runGuardsAndResolvers: 'paramsOrQueryParamsChange',
    data: { action: 'timetable.build' },
    loadComponent: async () =>
      (await withTimetable(import('@features/constraints/constraints')))
        .Constraints,
  },
  {
    path: 'emploi-du-temps/horaires',
    title: 'Horaires et semaines',
    canActivate: [signedInGuard, abilityGuard],
    canDeactivate: [unsavedGuard],
    runGuardsAndResolvers: 'paramsOrQueryParamsChange',
    data: { action: 'structure.manage' },
    loadComponent: async () =>
      (await withTimetable(import('@features/hours/hours'))).Hours,
  },
  ...SCHEDULE_PAGES.map(({ path, kind, action }) => ({
    path: `emploi-du-temps/${path}/:id`,
    title: 'Emploi du temps',
    canActivate: [signedInGuard, abilityGuard],
    data: { action, kind },
    loadComponent: async () =>
      (await withTimetable(import('@features/timetable/one-timetable')))
        .OneTimetable,
  })),
  {
    path: 'classes',
    title: 'Classes et groupes',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'structure.view' },
    loadComponent: async () =>
      (await import('@features/classes/classes')).Classes,
  },
  {
    path: 'enseignements',
    title: 'Enseignements',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'class.manage' },
    loadComponent: async () =>
      (await import('@features/courses/courses')).Courses,
  },
  {
    path: 'matieres',
    title: 'Matières',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'structure.manage' },
    loadComponent: async () =>
      (await import('@features/subjects/subjects')).Subjects,
  },
  {
    path: 'salles',
    title: 'Salles',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'structure.view' },
    loadComponent: async () => (await import('@features/rooms/rooms')).Rooms,
  },
  {
    path: 'annee',
    title: 'Année scolaire',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'structure.view' },
    loadComponent: async () =>
      (await import('@features/school-year/school-year')).SchoolYearPage,
  },
  {
    path: 'annee/preparer',
    title: 'Préparer l’année suivante',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'class.manage' },
    loadComponent: async () =>
      (await import('@features/next-year/next-year')).NextYear,
  },
  {
    path: 'annee/preparer/eleves',
    title: 'Placer les élèves',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'pupil.enrol' },
    loadComponent: async () =>
      (await import('@features/next-year/place-pupils')).PlacePupils,
  },
  {
    path: 'annee/preparer/groupes/voeux',
    title: 'Vœux',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'pupil.enrol' },
    loadComponent: async () =>
      (await import('@features/year-groups/pupil-choices')).PupilChoices,
  },
  {
    path: 'annee/preparer/groupes/reglages',
    title: 'Réglages des groupes',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'class.manage' },
    loadComponent: async () =>
      (await import('@features/year-groups/group-settings')).GroupSettings,
  },
  {
    path: 'annee/preparer/groupes/proposes',
    title: 'Groupes proposés',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'class.manage' },
    loadComponent: async () =>
      (await import('@features/year-groups/proposed-groups')).ProposedGroups,
  },
  {
    path: 'annee/preparer/groupes/separer',
    title: 'Séparer et réunir',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'placement.prepare' },
    loadComponent: async () =>
      (await import('@features/year-groups/separate-pupils')).SeparatePupils,
  },
  {
    path: 'annee/preparer/groupes/classes',
    title: 'Classes de la rentrée',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'class.manage' },
    loadComponent: async () =>
      (await import('@features/year-groups/year-classes')).YearClasses,
  },
  {
    path: 'classes/importer',
    title: 'Importer',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'import.run' },
    loadComponent: async () =>
      (await import('@features/import/import-start')).ImportStart,
  },
  {
    path: 'classes/importer/:id',
    title: 'Importer',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'import.run' },
    loadComponent: async () =>
      (await import('@features/import/import-page')).ImportPage,
  },
  {
    path: 'classes/:id',
    title: 'Classe ou groupe',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'structure.view' },
    loadComponent: async () =>
      (await import('@features/class-sheet/class-sheet')).ClassSheet,
  },
  {
    path: 'questionnaires',
    title: 'Questionnaires papier',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'form.manage' },
    loadComponent: async () =>
      (await import('@features/paper-forms/forms-list')).FormsList,
  },
  {
    path: 'questionnaires/nouveau',
    title: 'Nouveau questionnaire',
    canActivate: [signedInGuard, abilityGuard],
    canDeactivate: [unsavedGuard],
    data: { action: 'form.manage' },
    loadComponent: async () =>
      (await import('@features/paper-forms/new-form')).NewForm,
  },
  {
    path: 'questionnaires/:id/questionnaire',
    title: 'Questionnaire',
    canActivate: [signedInGuard, abilityGuard],
    canDeactivate: [unsavedGuard],
    data: { action: 'form.manage' },
    loadComponent: async () =>
      (await import('@features/paper-forms/form-questions')).FormQuestions,
  },
  {
    path: 'questionnaires/:id/impression',
    title: 'Impression',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'form.manage' },
    loadComponent: async () =>
      (await import('@features/paper-forms/form-print')).FormPrint,
  },
  {
    path: 'questionnaires/:id/scans',
    title: 'Scans',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'form.manage' },
    loadComponent: async () =>
      (await import('@features/paper-forms/form-scans')).FormScans,
  },
  {
    path: 'questionnaires/:id/pages',
    title: 'Compte des pages',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'form.manage' },
    loadComponent: async () =>
      (await import('@features/paper-forms/form-pages')).FormPages,
  },
  {
    path: 'questionnaires/:id/relecture',
    title: 'À relire',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'form.manage' },
    loadComponent: async () =>
      (await import('@features/paper-forms/form-review')).FormReview,
  },
  {
    path: 'questionnaires/:id/manquantes',
    title: 'Feuilles manquantes',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'form.manage' },
    loadComponent: async () =>
      (await import('@features/paper-forms/form-missing')).FormMissing,
  },
  {
    path: 'questionnaires/:id/resultats',
    title: 'Résultats',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'form.manage' },
    loadComponent: async () =>
      (await import('@features/paper-forms/form-results')).FormResults,
  },
  {
    path: 'personnes',
    title: 'Personnes',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'family_account.manage' },
    loadComponent: async () => (await import('@features/people/people')).People,
  },
  {
    path: 'personnes/codes',
    title: 'Codes à imprimer',
    canActivate: [signedInGuard, abilityGuard],
    canDeactivate: [codeSheetsGuard],
    data: { action: 'family_account.manage' },
    loadComponent: async () => (await import('@features/codes/codes')).Codes,
  },
  {
    path: 'trombinoscopes',
    title: 'Trombinoscopes',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'photo.view' },
    loadComponent: async () =>
      (await import('@features/photos/staff-photos')).StaffPhotos,
  },
  {
    path: 'personnes/photos',
    title: 'Importer les photos',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'photo.import' },
    loadComponent: async () =>
      (await import('@features/photos/photo-import')).PhotoImport,
  },
  {
    path: 'personnes/:id',
    title: 'Fiche',
    canActivate: [signedInGuard, abilityGuard],
    canDeactivate: [unsavedGuard],
    data: { action: 'family_account.manage' },
    loadComponent: async () =>
      (await import('@features/person/person')).PersonPage,
  },
  {
    path: 'personnel',
    title: 'Personnel',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'staff.manage' },
    loadComponent: async () => (await import('@features/staff/staff')).Staff,
  },
  {
    path: 'prets',
    title: 'Prêts de droits',
    canActivate: [signedInGuard, loanGuard],
    loadComponent: async () => (await import('@features/loans/loans')).Loans,
  },
  {
    path: 'ecrans',
    title: 'Écrans d’information',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: ['display.manage', 'display.write', 'alert.start'] },
    loadComponent: async () =>
      (await withDisplays(import('@features/displays/displays'))).Displays,
  },
  {
    path: 'ecrans/alerte',
    title: 'Alerte',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'alert.start' },
    loadComponent: async () =>
      (await withDisplays(import('@features/displays/alerts'))).Alerts,
  },
  {
    path: 'ecrans/alerte/reglages',
    title: 'Réglages des alertes',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'alert.manage' },
    loadComponent: async () =>
      (await withDisplays(import('@features/displays/alert-settings')))
        .AlertSettings,
  },
  {
    path: 'ecrans/:id',
    title: 'Composer un écran',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'display.manage' },
    loadComponent: async () =>
      (await withDisplays(import('@features/displays/compose'))).Compose,
  },
  {
    path: 'journal',
    title: 'Journal',
    canActivate: [signedInGuard, abilityGuard],
    data: { action: 'log.read' },
    loadComponent: async () => (await import('@features/logs/logs')).Logs,
  },
  {
    path: 'reglages',
    title: 'Réglages',
    canActivate: [signedInGuard, abilityGuard],
    canDeactivate: [unsavedGuard],
    data: { action: 'school.update' },
    loadComponent: async () =>
      (await import('@features/settings/settings')).Settings,
  },
  {
    path: 'reglages/connexion',
    title: 'Connexion',
    canActivate: [signedInGuard, abilityGuard],
    canDeactivate: [unsavedGuard],
    data: { action: 'sign_in.adjust' },
    loadComponent: async () =>
      (await import('@features/sign-in-settings/sign-in-settings'))
        .SignInSettings,
  },
  {
    path: 'acces-refuse',
    title: 'Accès refusé',
    canActivate: [signedInGuard],
    loadComponent: async () =>
      (await import('@features/refused/refused')).Refused,
  },
  {
    path: '**',
    title: 'Page introuvable',
    loadComponent: async () =>
      (await import('@features/not-found/not-found')).NotFound,
  },
];
