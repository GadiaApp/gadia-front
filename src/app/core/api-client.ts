import {
  HttpClient,
  HttpErrorResponse,
  HttpResponse,
} from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  Observable,
  Subject,
  catchError,
  map,
  tap,
  throwError,
  timeout,
} from 'rxjs';

import { Answer, Api, ApiError } from './api.types';

const TIMEOUT_MS = 15_000;

/** A file can be long to send, then to read */
const UPLOAD_TIMEOUT_MS = 180_000;

/**
 * Routes used by the application. An address that the API does not know does not compile.
 */
const ROUTES = {
  'school.show': ['GET', '/api/school'],
  'sign_in.show': ['GET', '/api/auth/session'],
  'sign_in.sign_in': ['POST', '/api/auth/login'],
  'sign_in.sign_out': ['POST', '/api/auth/logout'],
  'sign_in.answer_device': ['POST', '/api/auth/device'],
  'account_links.show_pending': ['GET', '/api/auth/link'],
  'account_links.link': ['POST', '/api/auth/link'],
  'account_links.forget': ['DELETE', '/api/auth/link'],
  'account_links.index': ['GET', '/api/account/links'],
  'account_links.remove': ['DELETE', '/api/account/links/:id'],
  'sign_in_settings.methods': ['GET', '/api/auth/methods'],
  'sign_in_settings.changes': ['GET', '/api/sign-in-changes'],
  'sign_in_settings.show': ['GET', '/api/settings/sign-in'],
  'sign_in_settings.choose': ['PUT', '/api/settings/sign-in'],
  'sign_in_settings.preview': ['POST', '/api/settings/sign-in/preview'],
  'sign_in_settings.add': ['POST', '/api/settings/identity-providers'],
  'sign_in_settings.check': ['POST', '/api/settings/identity-providers/check'],
  'sign_in_settings.change': ['PUT', '/api/settings/identity-providers/:id'],
  'second_step.enter': ['POST', '/api/auth/mfa/code'],
  'mfa.prove': ['POST', '/api/auth/proof'],
  'mfa.show': ['GET', '/api/account/mfa'],
  'mfa.start': ['POST', '/api/account/mfa'],
  'mfa.confirm': ['POST', '/api/account/mfa/confirm'],
  'mfa.renew_backup_codes': ['POST', '/api/account/mfa/backup-codes'],
  'mfa.remove': ['DELETE', '/api/account/mfa'],
  'password_reset.ask': ['POST', '/api/auth/password/forgotten'],
  'password_reset.check': ['POST', '/api/auth/password/check'],
  'password_reset.reset': ['POST', '/api/auth/password/reset'],
  'activation.check': ['POST', '/api/auth/activation/check'],
  'activation.activate': ['POST', '/api/auth/activation'],
  'subject_teachers.index': ['GET', '/api/subject-teachers'],
  'subject_teachers.show': ['GET', '/api/subjects/:id/teachers'],
  'subject_teachers.update': ['PUT', '/api/subjects/:id/teachers'],
  'subjects.index': ['GET', '/api/subjects'],
  'subjects.create': ['POST', '/api/subjects'],
  'subjects.update': ['PATCH', '/api/subjects/:id'],
  'subjects.set_parts': ['PUT', '/api/subjects/:id/parts'],
  'subjects.remove': ['DELETE', '/api/subjects/:id'],
  'choices.index': ['GET', '/api/years/:id/choices'],
  'choices.update': ['PUT', '/api/years/:id/choices'],
  'choices.update_options': ['PUT', '/api/years/:id/options'],
  'choices.update_trainings': ['PUT', '/api/years/:id/pupil-trainings'],
  'forms.index': ['GET', '/api/years/:id/forms'],
  'forms.create': ['POST', '/api/years/:id/forms'],
  'forms.preview': ['POST', '/api/years/:id/forms/preview'],
  'forms.show': ['GET', '/api/forms/:id'],
  'forms.update': ['PUT', '/api/forms/:id'],
  'forms.remove': ['DELETE', '/api/forms/:id'],
  'forms.make_sheets': ['POST', '/api/forms/:id/sheets'],
  'form_scans.index': ['GET', '/api/forms/:id/scans'],
  'form_scans.create': ['POST', '/api/forms/:id/scans'],
  'form_scans.retry': ['POST', '/api/form-scans/:id/retry'],
  'form_scans.attach': ['POST', '/api/form-pages/:id/sheet'],
  'form_scans.detach': ['DELETE', '/api/form-pages/:id/sheet'],
  'form_scans.show': ['GET', '/api/form-sheets/:id'],
  'form_scans.decide': ['PUT', '/api/form-sheets/:id/answer'],
  'form_scans.save': ['POST', '/api/forms/:id/choices'],
  'form_scans.close': ['POST', '/api/forms/:id/close'],
  'wishes.index': ['GET', '/api/years/:id/placement-wishes'],
  'wishes.create': ['POST', '/api/years/:id/placement-wishes'],
  'wishes.update': ['PUT', '/api/placement-wishes/:id'],
  'wishes.remove': ['DELETE', '/api/placement-wishes/:id'],
  'classes.show': ['GET', '/api/years/:id/levels/:levelId/classes'],
  'classes.update': ['PUT', '/api/years/:id/levels/:levelId/classes'],
  'classes.propose': ['POST', '/api/years/:id/levels/:levelId/class-plan'],
  'classes.move': ['PUT', '/api/class-plans/:id/pupils'],
  'classes.apply': ['POST', '/api/class-plans/:id/apply'],
  'electives.show': ['GET', '/api/years/:id/levels/:levelId/electives'],
  'electives.update': ['PUT', '/api/years/:id/levels/:levelId/electives'],
  'electives.propose': ['POST', '/api/years/:id/levels/:levelId/elective-plan'],
  'electives.places': ['GET', '/api/elective-plans/:id/places'],
  'electives.add_group': ['POST', '/api/elective-plans/:id/groups'],
  'electives.remove_group': ['POST', '/api/elective-plans/:id/groups/remove'],
  'electives.move': ['PUT', '/api/elective-plans/:id/pupils'],
  'electives.apply': ['POST', '/api/elective-plans/:id/apply'],
  'levels.index': ['GET', '/api/levels'],
  'levels.create': ['POST', '/api/levels'],
  'levels.sort': ['PUT', '/api/levels/order'],
  'levels.update': ['PATCH', '/api/levels/:id'],
  'levels.remove': ['DELETE', '/api/levels/:id'],
  'orientations.index': ['GET', '/api/years/:id/orientations'],
  'orientations.update': ['PUT', '/api/years/:id/orientations'],
  'orientations.confirm': ['POST', '/api/years/:id/orientations/confirm'],
  'orientations.decide': ['PUT', '/api/years/:id/orientation-decisions'],
  'trainings.index': ['GET', '/api/trainings'],
  'trainings.set_offers': ['PUT', '/api/trainings/:id/offers'],
  'trainings.create': ['POST', '/api/levels/:id/trainings'],
  'trainings.update': ['PATCH', '/api/trainings/:id'],
  'trainings.remove': ['DELETE', '/api/trainings/:id'],
  'trainings.set_class': ['PUT', '/api/groups/:id/trainings'],
  'staff.index': ['GET', '/api/staff'],
  'staff.give': ['POST', '/api/staff'],
  'staff.end': ['POST', '/api/staff/:id/end'],
  'staff.alerts': ['GET', '/api/staff/alerts'],
  'delegations.index': ['GET', '/api/delegations'],
  'delegations.colleagues': ['GET', '/api/colleagues'],
  'delegations.lend': ['POST', '/api/delegations'],
  'delegations.revoke': ['DELETE', '/api/delegations/:id'],
  'logs.security': ['GET', '/api/logs/security'],
  'logs.accesses': ['GET', '/api/logs/accesses'],
  'imports.index': ['GET', '/api/imports'],
  'imports.create': ['POST', '/api/imports'],
  'imports.show': ['GET', '/api/imports/:id'],
  'imports.state': ['GET', '/api/imports/:id/state'],
  'imports.cancel': ['DELETE', '/api/imports/:id'],
  'imports.items': ['GET', '/api/imports/:id/items'],
  'imports.decide': ['PUT', '/api/imports/:id/decisions'],
  'imports.apply': ['POST', '/api/imports/:id/apply'],
  'imports.check': ['POST', '/api/imports/:id/check'],
  'import_files.add': ['POST', '/api/imports/:id/files'],
  'import_files.add_official': ['POST', '/api/imports/:id/official-files'],
  'import_files.remove': ['DELETE', '/api/imports/:id/files/:fileId'],
  'import_files.choose_columns': [
    'PUT',
    '/api/imports/:id/files/:fileId/columns',
  ],
  'school.update': ['PUT', '/api/school'],
  'school.replace_logo': ['PUT', '/api/school/logo'],
  'school.remove_logo': ['DELETE', '/api/school/logo'],
  'right_settings.index': ['GET', '/api/settings/rights'],
  'right_settings.update': ['PUT', '/api/settings/rights/:key'],
  'groups.index': ['GET', '/api/groups'],
  'groups.overview': ['GET', '/api/years/:id/groups'],
  'groups.show': ['GET', '/api/groups/:id'],
  'exports.pupils': ['GET', '/api/groups/:id/export'],
  'exports.people': ['GET', '/api/people/export'],
  'exports.absences': ['GET', '/api/absences/export'],
  'exports.half_days': ['GET', '/api/half-days/export'],
  'exports.courses': ['GET', '/api/years/:id/courses/export'],
  'courses.index': ['GET', '/api/years/:id/courses'],
  'courses.create': ['POST', '/api/years/:id/courses'],
  'courses.set_hours': ['PUT', '/api/years/:id/course-hours'],
  'courses.show': ['GET', '/api/courses/:id'],
  'courses.update': ['PUT', '/api/courses/:id'],
  'courses.remove': ['DELETE', '/api/courses/:id'],
  'enrolments.create': ['POST', '/api/groups/:id/new-pupils'],
  'enrolments.enrol': ['POST', '/api/groups/:id/pupils'],
  'enrolments.remove': ['POST', '/api/groups/:id/pupils/remove'],
  'enrolments.depart': ['POST', '/api/departures'],
  'enrolments.cancel_departure': ['POST', '/api/departures/cancel'],
  'enrolments.change_class': ['POST', '/api/class-changes'],
  'groups.create': ['POST', '/api/years/:id/groups'],
  'groups.update': ['PATCH', '/api/groups/:id'],
  'groups.remove': ['DELETE', '/api/groups/:id'],
  'groups.choose_head_teachers': ['PUT', '/api/groups/:id/head-teachers'],
  'teachers.index': ['GET', '/api/teachers'],
  'enrolments.unplaced': ['GET', '/api/years/:id/unplaced-pupils'],
  'enrolments.placements': ['GET', '/api/years/:id/placements'],
  'school_years.index': ['GET', '/api/years'],
  'school_years.show': ['GET', '/api/years/:id'],
  'school_years.create': ['POST', '/api/years'],
  'school_years.update': ['PATCH', '/api/years/:id'],
  'next_year.copy': ['POST', '/api/years/:id/copy'],
  'next_year.reset': ['POST', '/api/years/:id/reset'],
  'next_year.preparation': ['GET', '/api/years/:id/preparation'],
  'rooms.index': ['GET', '/api/rooms'],
  'rooms.create': ['POST', '/api/rooms'],
  'rooms.update': ['PATCH', '/api/rooms/:id'],
  'rooms.remove': ['DELETE', '/api/rooms/:id'],
  'schedules.mine': ['GET', '/api/schedules/mine'],
  'schedules.choices': ['GET', '/api/schedules/choices'],
  'schedules.school': ['GET', '/api/schedules'],
  'schedules.group': ['GET', '/api/groups/:id/schedule'],
  'schedules.teacher': ['GET', '/api/teachers/:id/schedule'],
  'schedules.room': ['GET', '/api/rooms/:id/schedule'],
  'schedules.pupil': ['GET', '/api/pupils/:id/schedule'],
  'schedules.typical_group': ['GET', '/api/groups/:id/typical-week'],
  'schedules.typical_teacher': ['GET', '/api/teachers/:id/typical-week'],
  'schedules.typical_room': ['GET', '/api/rooms/:id/typical-week'],
  'schedules.typical_pupil': ['GET', '/api/pupils/:id/typical-week'],
  'schedules.changes': ['GET', '/api/schedules/changes'],
  'transit.show': ['GET', '/api/settings/transit'],
  'transit.search': ['GET', '/api/settings/transit/catalogue'],
  'transit.add': ['POST', '/api/settings/transit/networks'],
  'transit.remove': ['DELETE', '/api/settings/transit/networks/:id'],
  'transit.stations': ['GET', '/api/settings/transit/networks/:id/stations'],
  'transit.choose': ['PUT', '/api/settings/transit/networks/:id/stations'],
  'weather.show': ['GET', '/api/settings/weather'],
  'weather.search': ['GET', '/api/settings/weather/towns'],
  'weather.update': ['PUT', '/api/settings/weather'],
  'substitution_offers.day': ['GET', '/api/days/:day/offers'],
  'substitution_offers.create': ['PUT', '/api/occurrences/:id/offer'],
  'substitution_offers.withdraw': ['DELETE', '/api/occurrences/:id/offer'],
  'substitution_offers.mine': ['GET', '/api/substitution-offers'],
  'substitution_offers.take': ['POST', '/api/substitution-offers/:id/take'],
  'substitution_offers.decline': [
    'POST',
    '/api/substitution-offers/:id/decline',
  ],
  'substitution_offers.show_setting': [
    'GET',
    '/api/settings/substitution-offers',
  ],
  'substitution_offers.change_setting': [
    'PUT',
    '/api/settings/substitution-offers',
  ],
  'days.show': ['GET', '/api/days/:day'],
  'days.substitutes': ['GET', '/api/occurrences/:id/substitutes'],
  'days.places': ['GET', '/api/occurrences/:id/places'],
  'days.lesson': ['GET', '/api/occurrences/:id'],
  'days.lessons': ['GET', '/api/days/:day/lessons'],
  'days.staff': ['GET', '/api/days/:day/staff'],
  'days.neighbours': ['GET', '/api/occurrences/:id/neighbours'],
  'days.check_extra': ['POST', '/api/occurrences/check'],
  'room_choices.show': ['GET', '/api/occurrences/:id/room-choice'],
  'room_choices.update': ['PUT', '/api/occurrences/:id/room-choice'],
  'lesson_notes.show': ['GET', '/api/occurrences/:id/note'],
  'lesson_notes.update': ['PUT', '/api/occurrences/:id/note'],
  'days.rooms': ['GET', '/api/occurrences/:id/rooms'],
  'day_changes.substitute': ['PUT', '/api/occurrences/:id/substitute'],
  'day_changes.cancel': ['PUT', '/api/occurrences/:id/cancellation'],
  'day_changes.move': ['PUT', '/api/occurrences/:id/place'],
  'day_changes.change_rooms': ['PUT', '/api/occurrences/:id/rooms'],
  'day_changes.exchange': ['POST', '/api/occurrences/:id/exchange'],
  'day_changes.restore': ['POST', '/api/occurrences/:id/restore'],
  'day_changes.add': ['POST', '/api/occurrences'],
  'day_changes.remove': ['POST', '/api/occurrences/:id/remove'],
  'day_changes.join': ['POST', '/api/occurrences/:id/join'],
  'day_changes.change_teachers': ['PUT', '/api/occurrences/:id/teachers'],
  'day_changes.change_hours': ['PUT', '/api/occurrences/:id/hours'],
  'day_changes.cancel_all': ['POST', '/api/occurrences/cancellations'],
  'day_changes.restore_all': ['POST', '/api/occurrences/restorations'],
  'bookings.index': ['GET', '/api/bookings'],
  'bookings.free': ['GET', '/api/bookings/free'],
  'bookings.create': ['POST', '/api/bookings'],
  'bookings.decide': ['PUT', '/api/bookings/:id/decision'],
  'bookings.remove': ['DELETE', '/api/bookings/:id'],
  'equipment.index': ['GET', '/api/equipment'],
  'equipment.create': ['POST', '/api/equipment'],
  'equipment.update': ['PATCH', '/api/equipment/:id'],
  'equipment.remove': ['DELETE', '/api/equipment/:id'],
  'absences.declare_teacher': ['POST', '/api/teacher-absences'],
  'absences.change_teacher': ['PATCH', '/api/teacher-absences/:id'],
  'absences.remove_teacher': ['DELETE', '/api/teacher-absences/:id'],
  'absences.reason': ['GET', '/api/teacher-absences/:id/reason'],
  'absences.declare_group': ['POST', '/api/group-absences'],
  'absences.preview_group': ['POST', '/api/group-absences/preview'],
  'absences.remove_group': ['POST', '/api/group-absences/:id/remove'],
  'attendance.day': ['GET', '/api/attendance/days/:day'],
  'attendance.classes': ['GET', '/api/attendance/classes/:day'],
  'attendance.pupil': ['GET', '/api/pupils/:id/attendance'],
  'attendance.settings': ['GET', '/api/attendance/settings'],
  'attendance.configure': ['PUT', '/api/attendance/settings'],
  'pupil_absences.decide': ['POST', '/api/absences/decisions'],
  'pupil_absences.to_handle': ['GET', '/api/absences/to-handle'],
  'pupil_absences.preview_notices': ['POST', '/api/absences/notices/preview'],
  'pupil_absences.warn': ['POST', '/api/absences/notices'],
  'absence_statements.index': ['GET', '/api/absences/:id/statements'],
  'family_attendance.index': ['GET', '/api/family/attendance'],
  'family_attendance.reasons': ['GET', '/api/family/absence-reasons'],
  'family_attendance.create': ['POST', '/api/family/pupils/:id/statements'],
  'family_attendance.withdraw': ['DELETE', '/api/family/statements/:id'],
  'family_attendance.attach': ['PUT', '/api/family/statements/:id/file'],
  'pupil_follow_up.thresholds': ['GET', '/api/attendance/thresholds/:month'],
  'pupil_follow_up.handle_threshold': [
    'PUT',
    '/api/attendance/thresholds/:month',
  ],
  'pupil_follow_up.exempt': ['POST', '/api/exemptions'],
  'pupil_follow_up.change_exemption': ['PUT', '/api/exemptions/:id'],
  'pupil_follow_up.remove_exemption': ['DELETE', '/api/exemptions/:id'],
  'absence_statements.create': ['POST', '/api/pupils/:id/statements'],
  'absence_statements.withdraw': ['DELETE', '/api/absence-statements/:id'],
  'study.day': ['GET', '/api/study/:day'],
  'study.show': ['GET', '/api/study/:day/:startMinute/:endMinute/:place'],
  'study.write': ['PUT', '/api/study/:day/:startMinute/:endMinute/:place'],
  'study.gate': ['GET', '/api/gate'],
  'study.rules': ['GET', '/api/groups/:id/leave-rules'],
  'study.change_rules': ['PUT', '/api/leave-rules'],
  'incidents.settings': ['GET', '/api/record-settings'],
  'incidents.configure': ['PUT', '/api/record-settings'],
  'incidents.create_kind': ['POST', '/api/incident-kinds'],
  'incidents.change_kind': ['PATCH', '/api/incident-kinds/:id'],
  'incidents.index': ['GET', '/api/incidents'],
  'incidents.show': ['GET', '/api/incidents/:id'],
  'incidents.report': ['POST', '/api/incidents'],
  'incidents.update': ['PUT', '/api/incidents/:id'],
  'measures.index': ['GET', '/api/measures'],
  'measures.detentions': ['GET', '/api/detentions/:day'],
  'measures.punish': ['POST', '/api/punishments'],
  'measures.prepare': ['POST', '/api/sanctions'],
  'measures.update': ['PUT', '/api/measures/:id'],
  'measures.cancel': ['POST', '/api/measures/:id/cancellation'],
  'measures.publish': ['PUT', '/api/measures/:id/publication'],
  'measures.conclude': ['PUT', '/api/measures/:id/outcome'],
  'measures.pronounce': ['POST', '/api/measures/:id/pronouncement'],
  'measures.lift': ['POST', '/api/measures/:id/lifting'],
  'notebook.index': ['GET', '/api/notebook-entries'],
  'notebook.write': ['POST', '/api/notebook-entries'],
  'notebook.update': ['PUT', '/api/notebook-entries/:id'],
  'notebook.remove': ['POST', '/api/notebook-entries/:id/remove'],
  'notebook.publish': ['PUT', '/api/notebook-entries/:id/publication'],
  'pupil_record.search': ['GET', '/api/records/pupils'],
  'pupil_record.groups': ['GET', '/api/records/groups'],
  'pupil_record.group_pupils': ['GET', '/api/records/groups/:id/pupils'],
  'pupil_record.mine': ['GET', '/api/records/mine'],
  'pupil_record.classes': ['GET', '/api/records/classes'],
  'pupil_record.pupil': ['GET', '/api/pupils/:id/record'],
  'pupil_record.family': ['GET', '/api/family/record'],
  'pupil_record.sign': ['POST', '/api/family/record/signatures'],
  'support_plans.index': ['GET', '/api/support-plans'],
  'support_plans.create': ['POST', '/api/support-plans'],
  'support_plans.update': ['PUT', '/api/support-plans/:id'],
  'support_plans.remove': ['POST', '/api/support-plans/:id/remove'],
  'support_plans.adjustments': ['GET', '/api/adjustments'],
  'letters.to_remind': ['GET', '/api/absences/to-remind'],
  'letters.preview': ['POST', '/api/letters/preview'],
  'letters.create': ['POST', '/api/letters'],
  'letter_templates.index': ['GET', '/api/letter-templates'],
  'letter_templates.create': ['POST', '/api/letter-templates'],
  'letter_templates.update': ['PUT', '/api/letter-templates/:id'],
  'letter_templates.remove': ['DELETE', '/api/letter-templates/:id'],
  'letter_templates.change_letterhead': ['PUT', '/api/letterhead'],
  'absence_reasons.index': ['GET', '/api/absence-reasons'],
  'absence_reasons.create': ['POST', '/api/absence-reasons'],
  'absence_reasons.update': ['PATCH', '/api/absence-reasons/:id'],
  'absence_reasons.remove': ['DELETE', '/api/absence-reasons/:id'],
  'roll_calls.today': ['GET', '/api/roll-calls/today'],
  'roll_calls.show': ['GET', '/api/occurrences/:id/roll-call'],
  'roll_calls.finish': ['PUT', '/api/occurrences/:id/roll-call'],
  'school_hours.slots': ['GET', '/api/years/:id/slots'],
  'school_hours.update_slots': ['PUT', '/api/years/:id/slots'],
  'school_hours.weeks': ['GET', '/api/years/:id/weeks'],
  'school_hours.propose_weeks': ['GET', '/api/years/:id/week-proposal'],
  'school_hours.update_weeks': ['PUT', '/api/years/:id/weeks'],
  'timetable_rules.show': ['GET', '/api/years/:id/rules'],
  'timetable_rules.copy': ['POST', '/api/years/:id/rules/copy'],
  'timetable_rules.update_hours': ['PUT', '/api/years/:id/rules/hours'],
  'timetable_rules.update_recess': ['PUT', '/api/years/:id/rules/recess'],
  'timetable_rules.update_limits': ['PUT', '/api/years/:id/rules/limits'],
  'timetable_rules.update_subjects': ['PUT', '/api/years/:id/rules/subjects'],
  'timetable_rules.update_places': ['PUT', '/api/years/:id/rules/places'],
  'timetables.index': ['GET', '/api/years/:id/timetables'],
  'timetables.create': ['POST', '/api/years/:id/timetables'],
  'timetables.update': ['PATCH', '/api/timetables/:id'],
  'timetables.remove': ['DELETE', '/api/timetables/:id'],
  'lessons.index': ['GET', '/api/timetables/:id/lessons'],
  'lessons.create': ['POST', '/api/timetables/:id/lessons'],
  'lessons.remove': ['POST', '/api/timetables/:id/lessons/remove'],
  'lessons.update': ['PATCH', '/api/lessons/:id'],
  'lesson_places.places': ['GET', '/api/lessons/:id/places'],
  'lesson_places.exchanges': ['GET', '/api/lessons/:id/exchanges'],
  'lesson_places.rooms': ['GET', '/api/lessons/:id/rooms'],
  'lesson_places.issues': ['GET', '/api/timetables/:id/issues'],
  'lesson_places.move': ['POST', '/api/timetables/:id/moves'],
  'lesson_places.link': ['POST', '/api/timetables/:id/links'],
  'lesson_places.unlink': ['DELETE', '/api/lesson-links/:id'],
  'publications.check': ['GET', '/api/timetables/:id/publication'],
  'publications.publish': ['POST', '/api/timetables/:id/publication'],
  'publications.accept': ['POST', '/api/timetables/:id/agreements'],
  'publications.withdraw': ['DELETE', '/api/conflict-agreements/:id'],
  'solver.check': ['POST', '/api/timetables/:id/solver-check'],
  'calculations.solver': ['GET', '/api/solver'],
  'calculations.last': ['GET', '/api/timetables/:id/calculation'],
  'calculations.create': ['POST', '/api/timetables/:id/calculations'],
  'calculations.stop': ['POST', '/api/calculations/:id/stop'],
  'calculations.result': ['GET', '/api/calculations/:id/result'],
  'calculations.accept': ['POST', '/api/calculations/:id/accept'],
  'calculations.remove': ['DELETE', '/api/calculations/:id'],
  'repairs.draft': ['POST', '/api/timetables/:id/repairs'],
  'repairs.day': ['POST', '/api/days/:day/repairs'],
  'day_changes.move_all': ['POST', '/api/occurrences/moves'],
  'sites.index': ['GET', '/api/sites'],
  'sites.create': ['POST', '/api/sites'],
  'sites.update': ['PATCH', '/api/sites/:id'],
  'sites.remove': ['DELETE', '/api/sites/:id'],
  'room_types.index': ['GET', '/api/room-types'],
  'room_types.create': ['POST', '/api/room-types'],
  'room_types.update': ['PATCH', '/api/room-types/:id'],
  'room_types.remove': ['DELETE', '/api/room-types/:id'],
  'term_plans.create': ['POST', '/api/years/:id/term-plans'],
  'term_plans.update': ['PUT', '/api/term-plans/:id'],
  'term_plans.remove': ['DELETE', '/api/term-plans/:id'],
  'closures.create': ['POST', '/api/years/:id/closures'],
  'closures.read_official': ['GET', '/api/years/:id/official-closures'],
  'closures.create_many': ['POST', '/api/years/:id/closures/batch'],
  'closures.update': ['PATCH', '/api/closures/:id'],
  'closures.remove': ['DELETE', '/api/closures/:id'],
  'people.index': ['GET', '/api/people'],
  'people.show': ['GET', '/api/people/:id'],
  'people.update': ['PATCH', '/api/people/:id'],
  'people.update_staff': ['PATCH', '/api/staff/people/:id'],
  'pupils.show': ['GET', '/api/pupils/:id'],
  'photos.group': ['GET', '/api/groups/:id/photos'],
  'photos.team': ['GET', '/api/groups/:id/team-photos'],
  'photos.staff': ['GET', '/api/staff-photos'],
  'photos.pupil': ['GET', '/api/pupils/:id/photo'],
  'photos.put': ['PUT', '/api/people/:id/photo'],
  'photos.remove': ['DELETE', '/api/people/:id/photo'],
  'photos.allow': ['PUT', '/api/photos/permissions'],
  'photos.match': ['POST', '/api/photos/matches'],
  'photos.child': ['GET', '/api/family/pupils/:id/photo'],
  'photos.allow_child': ['PUT', '/api/family/pupils/:id/photo'],
  'guardians.add': ['POST', '/api/pupils/:id/guardians'],
  'guardians.change_access': ['PUT', '/api/pupils/:id/guardians/:guardianId'],
  'accounts.disable': ['POST', '/api/people/:id/account/disable'],
  'accounts.enable': ['POST', '/api/people/:id/account/enable'],
  'accounts.remove_second_step': ['DELETE', '/api/people/:id/account/mfa'],
  'accounts.remove_link': ['DELETE', '/api/people/:id/account/links/:linkId'],
  'accounts.issue_codes': ['POST', '/api/accounts/codes'],
  'recovery_email.show': ['GET', '/api/account/recovery-email'],
  'recovery_email.ask': ['POST', '/api/account/recovery-email'],
  'recovery_email.confirm': ['POST', '/api/account/recovery-email/confirm'],
  'recovery_email.remove': ['DELETE', '/api/account/recovery-email'],
  'my_account.change_password': ['POST', '/api/account/password'],
  'my_account.list_sessions': ['GET', '/api/account/sessions'],
  'my_account.close_session': ['DELETE', '/api/account/sessions/:id'],
  'my_account.close_other_sessions': ['DELETE', '/api/account/sessions'],
  'calendars.index': ['GET', '/api/account/calendars'],
  'calendars.open': ['POST', '/api/account/calendars'],
  'calendars.remove': ['DELETE', '/api/account/calendars/:id'],
  'my_account.list_events': ['GET', '/api/account/events'],
  'displays.index': ['GET', '/api/displays'],
  'displays.link': ['POST', '/api/displays'],
  'displays.switch': ['POST', '/api/displays/power'],
  'displays.update': ['PUT', '/api/displays/:id'],
  'displays.remove': ['DELETE', '/api/displays/:id'],
  'displays.preview': ['POST', '/api/displays/:id/preview'],
  'displays.add_image': ['POST', '/api/display-images'],
  'display_messages.index': ['GET', '/api/display-messages'],
  'display_messages.create': ['POST', '/api/display-messages'],
  'display_messages.stop': ['POST', '/api/display-messages/:id/stop'],
  'alerts.index': ['GET', '/api/alerts'],
  'alerts.start': ['POST', '/api/alerts'],
  'alerts.end': ['POST', '/api/alerts/:id/end'],
  'alerts.settings': ['GET', '/api/alert-models'],
  'alerts.create_model': ['POST', '/api/alert-models'],
  'alerts.update_model': ['PUT', '/api/alert-models/:id'],
  'alerts.remove_model': ['DELETE', '/api/alert-models/:id'],
} as const satisfies {
  [Name in keyof Api]?: readonly [Api[Name]['method'], Api[Name]['url']];
};

export type RouteName = keyof typeof ROUTES;
export type Response<Name extends RouteName> = Api[Name]['response'];

type Part = 'params' | 'query' | 'body';
type IsOptional<Value> = Record<never, never> extends Value ? true : false;
type Input<Name extends RouteName> = {
  [
    Key in Part as IsOptional<Api[Name][Key]> extends true ? never : Key
  ]: Api[Name][Key];
} & {
  [
    Key in Part as IsOptional<Api[Name][Key]> extends true ? Key : never
  ]?: Api[Name][Key];
};
type Arguments<Name extends RouteName> =
  IsOptional<Input<Name>> extends true
    ? [input?: Input<Name>]
    : [input: Input<Name>];

interface RawInput {
  params?: Record<string, string | number>;
  query?: Record<string, string | number | null | undefined>;
  body?: object;
}

/**
 * Why a call failed: refused by the API, or never answered by it.
 */
export class ApiFailure extends Error {
  constructor(
    readonly kind: 'refused' | 'unreachable',
    readonly code = '',
    readonly fields: { field: string; rule: string }[] = [],
    /** Time to wait before the next try, in seconds */
    readonly retryAfter: number | null = null,
    /** Proof to give before trying again */
    readonly needs: ApiError['error']['needs'] | null = null,
    /** Who stops a change about several people */
    readonly personId: string | null = null,
    /** How many things stop a change */
    readonly count: number | null = null,
    /** Attempts left before a wait */
    readonly remaining: number | null = null,
    /** When a printed code stopped working */
    readonly expiredAt: string | null = null,
  ) {
    super(code || kind);
  }
}

/** The API is stopped, or broken: what this device has kept can serve instead */
export const isDown = ({ kind, code }: ApiFailure) =>
  kind === 'unreachable' ||
  code === 'E_UNAVAILABLE' ||
  code === 'INTERNAL_SERVER_ERROR';

/**
 * A proxy or another site can answer in place of the API: only its own shape is trusted.
 */
function readFailure(error: unknown): ApiFailure {
  if (error instanceof ApiFailure) return error;
  if (!(error instanceof HttpErrorResponse))
    return new ApiFailure('unreachable');
  const body = error.error as Partial<ApiError> | null;
  if (body?.success !== false || !body.error?.code)
    return new ApiFailure('unreachable');
  const wait = Number(error.headers.get('Retry-After'));
  return new ApiFailure(
    'refused',
    body.error.code,
    body.error.fields ?? [],
    wait > 0 ? wait : null,
    body.error.needs ?? null,
    body.error.personId ?? null,
    body.error.count ?? null,
    body.error.remaining ?? null,
    body.error.expiredAt ?? null,
  );
}

/**
 * The school has closed the space during the session. Linking an account is refused in the same
 * way, about somebody who is not signed in yet.
 */
const isShut = (name: RouteName, { code }: ApiFailure) =>
  code === 'E_SPACE_CLOSED' && name !== 'account_links.link';

/** The service worker leaves such a call to the browser: no answer goes through it */
const OUTSIDE_WORKER = { 'ngsw-bypass': 'true' };

/** Nobody touches the page: the server must not keep the session open for this */
const IN_BACKGROUND = { 'x-gadia-background': '1' };

/**
 * The only way to talk to the API.
 */
@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);
  private readonly closed = new Subject<void>();
  private readonly unfinished = new Subject<void>();
  private readonly refusals = new Subject<void>();
  private readonly answers = new Subject<void>();

  /** The API says that nobody is signed in any more */
  readonly signedOut = this.closed.asObservable();

  /** The API wants the second step before anything else, or no longer opens the space */
  readonly stepMissing = this.unfinished.asObservable();

  /** The API refuses an action that the page thought allowed */
  readonly rightMissing = this.refusals.asObservable();

  /** The API has accepted a call: it has seen the person */
  readonly answered = this.answers.asObservable();

  call<Name extends RouteName>(
    name: Name,
    ...[input]: Arguments<Name>
  ): Observable<Response<Name>> {
    return this.send(name, input);
  }

  /**
   * For a page that reads itself again: an unattended computer still signs out.
   */
  callQuietly<Name extends RouteName>(
    name: Name,
    ...[input]: Arguments<Name>
  ): Observable<Response<Name>> {
    return this.send(name, input, true);
  }

  private send<Name extends RouteName>(
    name: Name,
    input: Input<Name> | undefined,
    isQuiet = false,
  ): Observable<Response<Name>> {
    const [method, pattern] = ROUTES[name];
    const { params = {}, query = {}, body } = (input ?? {}) as RawInput;
    const url = pattern.replace(/:(\w+)/g, (_, key: string) =>
      encodeURIComponent(params[key]),
    );
    const search = Object.fromEntries(
      Object.entries(query).filter(
        (entry): entry is [string, string | number] => Boolean(entry[1]),
      ),
    );
    return this.http
      .request<Answer<Response<Name>> | null>(method, url, {
        body,
        params: search,
        headers: { ...OUTSIDE_WORKER, ...(isQuiet && IN_BACKGROUND) },
        observe: 'response',
      })
      .pipe(
        timeout(body instanceof FormData ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS),
        map((response) => this.readData(response)),
        tap(() => isQuiet || this.answers.next()),
        catchError((error: unknown) => {
          const failure = readFailure(error);
          if (failure.code === 'E_SIGNED_OUT') this.closed.next();
          if (failure.code === 'E_MFA_REQUIRED' || isShut(name, failure))
            this.unfinished.next();
          if (failure.code === 'E_RIGHT_MISSING') this.refusals.next();
          return throwError(() => failure);
        }),
      );
  }

  private readData<Data>({ body }: HttpResponse<Answer<Data> | null>) {
    if (body?.success !== true) throw new ApiFailure('unreachable');
    return body.data;
  }
}
