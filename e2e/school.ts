import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { AxeBuilder } from '@axe-core/playwright';
import {
  APIRequestContext,
  expect,
  Page,
  test as base,
} from '@playwright/test';

export const PASSWORD = 'une phrase assez courte';

const ROOT = join(__dirname, '..', '.e2e');
let used = 0;

const STAFF = /School life|Supervisor|Management|Administrator/;

/**
 * Login of a person who needs no second step. Each call gives the next one, so that the
 * refusals of a test do not slow another one down.
 */
export function nextLogin(): string {
  const lines = readFileSync(join(ROOT, 'accounts.txt'), 'utf8').split('\n');
  const logins = lines
    .filter((line) => !STAFF.test(line))
    .flatMap((line) => line.match(/[a-z][a-z-]*\.[a-z][a-z0-9-]*/g) ?? []);
  if (!logins.length) throw new Error('The fictional school has no account');
  return logins[used++ % logins.length];
}

const runCommand = (name: string, login: string) =>
  execFileSync('node', ['ace', name, login], {
    cwd: join(ROOT, 'api'),
    encoding: 'utf8',
  });

/**
 * Gives a new code to an account, as the administrator of the server does.
 */
export function newCode(login: string): string {
  const output = runCommand('account:code', login);
  const code = /Code: (\S+)/.exec(output)?.[1];
  if (!code) throw new Error(`No code in: ${output}`);
  return code;
}

const CONNECT = `
  import pg from 'pg';
  const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_DATABASE } = process.env;
  const client = new pg.Client({
    host: DB_HOST,
    port: Number(DB_PORT),
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_DATABASE,
  });
  await client.connect();
`;

/** Runs a program next to the API, with access to its database */
function changeDatabase(program: string, ...given: string[]) {
  const source = CONNECT + program;
  const options = ['--input-type=module', '--env-file=.env', '-e', source];
  return execFileSync('node', [...options, ...given], {
    cwd: join(ROOT, 'api'),
    encoding: 'utf8',
  });
}

const LEAVE_ROOM = `
  const [login, day, kept] = process.argv.slice(1);
  const { rows } = await client.query(
    "select o.lesson_id, (select k.room_type_id from room_type_links k where k.room_id = r.room_id limit 1) as type_id from occurrences o join occurrence_teachers t on t.occurrence_id = o.id join accounts a on a.person_id = t.teacher_id join lesson_rooms r on r.lesson_id = o.lesson_id where a.login = $1 and o.held_on = $2 and exists (select from room_type_links k where k.room_id = r.room_id) order by o.start_minute limit 1",
    [login, day],
  );
  if (rows.length !== 1) throw new Error('No lesson has a typed room for ' + login);
  const [{ lesson_id, type_id }] = rows;
  await client.query('update lessons set needs_room = true, room_type_id = $2 where id = $1', [lesson_id, type_id]);
  if (kept) {
    await client.query('update lessons set is_room_pending = true where id = $1', [lesson_id]);
    await client.query('update occurrences set is_room_pending = true where lesson_id = $1', [lesson_id]);
    await client.end();
    process.exit(0);
  }
  await client.query('delete from lesson_rooms where lesson_id = $1', [lesson_id]);
  await client.query('delete from occurrence_rooms where occurrence_id in (select id from occurrences where lesson_id = $1)', [lesson_id]);
  await client.end();
`;

/** The first lesson of a teacher on a day now only asks for a type of room, every week */
export const leaveRoomToChoose = (login: string, day: string) =>
  changeDatabase(LEAVE_ROOM, login, day);

/** The same, with a room that is kept until the teacher confirms it */
export const leaveRoomToConfirm = (login: string, day: string) =>
  changeDatabase(LEAVE_ROOM, login, day, 'kept');

const AGE = `
  const [login, days] = process.argv.slice(1);
  const { rowCount } = await client.query(
    "update accounts set recovery_email_verified_at = now() - $2 * interval '1 day' where login = $1",
    [login, Number(days)],
  );
  await client.end();
  if (rowCount !== 1) throw new Error('No account is named ' + login);
`;

/**
 * Makes the recovery address of an account older, instead of waiting.
 */
export function ageRecoveryAddress(login: string, days: number) {
  changeDatabase(AGE, login, String(days));
}

const BRING_LESSONS = `
  const [rank, day, minute] = process.argv.slice(1);
  const now = Number(minute);
  const { rows } = await client.query(
    \`select t.teacher_id, a.login, (array_agg(o.id order by o.held_on desc))[1:2] as lessons
     from teachings t
     join accounts a on a.person_id = t.teacher_id
     join occurrences o on o.course_id = t.course_id
     join course_groups cg on cg.course_id = t.course_id
     join groups g on g.id = cg.group_id and g.kind = 'class'
     where not o.is_cancelled and not o.has_own_teachers
     and not exists (select 1 from course_groups x where x.course_id = cg.course_id and x.group_id <> cg.group_id)
     and not exists (select 1 from teachings x where x.course_id = t.course_id and x.teacher_id <> t.teacher_id)
     group by t.teacher_id, a.login, t.course_id
     having count(*) > 20
     order by a.login desc, t.course_id\`,
  );
  const teachers = [...new Map(rows.map((row) => [row.login, row])).values()];
  const { teacher_id, login, lessons } = teachers[Number(rank)];
  await client.query(
    \`update occurrences set is_cancelled = true
     where held_on = $1 and course_id in (select course_id from teachings where teacher_id = $2)\`,
    [day, teacher_id],
  );
  const move = (id, start, end) => client.query(
    \`update occurrences set held_on = $1, start_minute = $2, end_minute = $3, is_moved = true, is_cancelled = false
     where id = $4\`,
    [day, start, end, id],
  );
  await move(lessons[1], Math.max(0, now - 70), Math.max(1, now - 15));
  await move(lessons[0], Math.max(1, now - 8), Math.min(1440, Math.max(1, now - 8) + 55));
  await client.end();
  console.log(login);
`;

/**
 * A teacher who is giving a lesson now, and has given one to the same class before: the roll
 * call only opens at the hour of the lesson. Another rank gives another teacher.
 */
export function teacherAtWork(rank: number) {
  const now = new Date();
  const day = now.toLocaleDateString('sv');
  const minute = now.getHours() * 60 + now.getMinutes();
  return changeDatabase(
    BRING_LESSONS,
    String(rank),
    day,
    String(minute),
  ).trim();
}

const FIND_HEAD_TEACHER = `
  const [login, day] = process.argv.slice(1);
  const { rows } = await client.query(
    \`select h.login from accounts a
     join teachings t on t.teacher_id = a.person_id
     join occurrences o on o.course_id = t.course_id and o.held_on = $2 and not o.is_cancelled
     join course_groups cg on cg.course_id = t.course_id
     join head_teachers ht on ht.group_id = cg.group_id
     join accounts h on h.person_id = ht.teacher_id
     where a.login = $1 limit 1\`,
    [login, day],
  );
  await client.end();
  console.log(rows[0].login);
`;

/** The head teacher of the class that this teacher has today */
export function headTeacherOfClassOf(login: string) {
  const day = new Date().toLocaleDateString('sv');
  return changeDatabase(FIND_HEAD_TEACHER, login, day).trim();
}

const COPY_DAY = `
  const [weeks] = process.argv.slice(1);
  const { rows } = await client.query(
    \`with model as (
       select held_on from occurrences where extract(isodow from held_on) < 6
       group by held_on having count(*) > 50 order by held_on limit 1
     ), past as (
       select held_on, held_on - 7 * (((held_on - current_date) / 7)::int + 1 + $1::int) as day from model
     ), fresh as materialized (
       select o.id as old_id, gen_random_uuid() as id, past.day,
         o.start_minute = 610 and exists (
           select from occurrence_groups og join groups g on g.id = og.group_id
           where og.occurrence_id = o.id and g.name = '2de C'
         ) as is_cancelled
       from occurrences o join past on past.held_on = o.held_on and not o.is_moved
     ), copied as (
       insert into occurrences
       select (jsonb_populate_record(o, jsonb_build_object('id', f.id, 'held_on', f.day, 'planned_on', f.day, 'is_cancelled', f.is_cancelled))).*
       from occurrences o join fresh f on f.old_id = o.id
       returning held_on
     ), linked as (
       insert into occurrence_groups
       select (jsonb_populate_record(g, jsonb_build_object('occurrence_id', f.id))).*
       from occurrence_groups g join fresh f on f.old_id = g.occurrence_id
     )
     select cast(min(held_on) as text) as day from copied\`,
    [weeks],
  );
  await client.end();
  console.log(rows[0].day);
`;

/**
 * Gives lessons to a day that is over, with those of a day to come: the fictional school has
 * none before it is made. The lesson of 10 h 10 of one class is cancelled. Another number gives
 * another day.
 */
export const pastSchoolDay = (weeks: number) =>
  changeDatabase(COPY_DAY, String(weeks)).trim();

const FIND_GUARDIAN = `
  const [login, day] = process.argv.slice(1);
  const { rows } = await client.query(
    \`select p.login, pupil.login as pupil from accounts a
     join teachings t on t.teacher_id = a.person_id
     join occurrences o on o.course_id = t.course_id and o.held_on = $2 and not o.is_cancelled
     join course_groups cg on cg.course_id = t.course_id
     join enrolments e on e.group_id = cg.group_id
     join absences x on x.pupil_id = e.pupil_id and x.held_on = $2 and x.voided_at is null
     join guardianships g on g.pupil_id = x.pupil_id and g.access = 'full'
     join accounts p on p.person_id = g.guardian_id
     join accounts pupil on pupil.person_id = x.pupil_id
     where a.login = $1
     and not exists (select 1 from staff_roles s where s.person_id = g.guardian_id)
     order by p.login limit 1\`,
    [login, day],
  );
  await client.end();
  console.log(JSON.stringify(rows[0]));
`;

/** Somebody who can answer for the pupil that this teacher has noted as absent, and the pupil */
export function guardianOfAbsentPupilOf(teacher: string) {
  const day = new Date().toLocaleDateString('sv');
  const { login, pupil } = JSON.parse(
    changeDatabase(FIND_GUARDIAN, teacher, day),
  ) as Record<string, string>;
  return { login, pupil };
}

/** Login of the first account whose label starts so */
export function loginOf(label: string): string {
  const lines = readFileSync(join(ROOT, 'accounts.txt'), 'utf8').split('\n');
  const line = lines.find((one) => one.includes(label));
  return line!.match(/[a-z-]+\.[a-z-]+\d*/)![0];
}

/**
 * An account ready to sign in with PASSWORD.
 */
export async function activeLogin(
  request: APIRequestContext,
  login = nextLogin(),
) {
  runCommand('account:mfa:remove', login);
  const answer = await request.post('/api/auth/activation', {
    data: { login, code: newCode(login), password: PASSWORD },
  });
  expect(answer.status()).toBe(200);
  await request.post('/api/auth/logout');
  return login;
}

export async function signIn(page: Page, login: string, password = PASSWORD) {
  await page.getByLabel('Identifiant').fill(login);
  await page.getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
}

export const openMenu = (page: Page) =>
  page.getByRole('button', { name: /^Menu de / }).click();

/** Waits for the end: leaving the page earlier would cut the request */
export async function signOut(page: Page) {
  await openMenu(page);
  await page.getByRole('menuitem', { name: 'Se déconnecter' }).click();
  await expect(
    page.getByRole('heading', { name: 'Connexion', level: 1 }),
  ).toBeVisible();
}

/**
 * What the application of a phone shows, computed as in RFC 6238. A code is only accepted
 * once: "gap" takes one before or after the present one.
 */
export function phoneCode(secret: string, gap: -1 | 0 | 1) {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret.replace(/\s/g, '')]
    .map((letter) => letters.indexOf(letter).toString(2).padStart(5, '0'))
    .join('');
  const key = Buffer.from(
    bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)),
  );
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / PERIOD) + gap));
  const digest = createHmac('sha1', key).update(counter).digest();
  const value = digest.readUInt32BE(digest[19] & 15) & 0x7fffffff;
  return String(value % 1_000_000).padStart(6, '0');
}

const PERIOD = 30_000;
const SHORTEST_REST = 3_000;

/** A timer can end a little before the clock changes period */
const TIMER_MARGIN = 200;

/**
 * The code before the present one, with enough time left to be sent: once the present one
 * changes, it is too old.
 */
async function previousPhoneCode(secret: string) {
  const rest = PERIOD - (Date.now() % PERIOD);
  if (rest < SHORTEST_REST)
    await new Promise((resolve) => setTimeout(resolve, rest + TIMER_MARGIN));
  return phoneCode(secret, -1);
}

/**
 * Follows the page that adds a second step, until the page after it.
 */
export async function setUpSecondStep(page: Page, check = false) {
  const look = () => (check ? checkScreen(page) : undefined);
  await page
    .getByRole('button', { name: 'J’ai une application, commencer' })
    .waitFor();
  await look();
  await page
    .getByRole('button', { name: 'J’ai une application, commencer' })
    .click();
  await expect(page.getByRole('img', { name: /^QR code/ })).toBeVisible();
  await look();
  const secret = (await page.locator('[data-secret]').textContent())!.trim();
  await page.getByLabel('Code à 6 chiffres').focus();
  await page.keyboard.type(await previousPhoneCode(secret));
  await expect(
    page.getByText(/La double authentification est activée/),
  ).toBeVisible();
  await look();
  const backupCodes = await page.locator('[data-print] code').allTextContents();
  expect(backupCodes).toHaveLength(10);
  const kept = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href]),
  );
  for (const value of [secret.replace(/\s/g, ''), ...backupCodes])
    expect(kept).not.toContain(value);
  await page.getByText('Je les ai gardés').click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  return { secret, backupCodes };
}

/** In pixels: a longer picture is refused by the browsers */
const LARGEST_PICTURE = 32_767;

/** A page can have another content for a phone: it is ready once it is drawn again */
async function resize(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.evaluate(
    () =>
      new Promise((drawn) =>
        setTimeout(() => requestAnimationFrame(drawn), 50),
      ),
  );
}

/**
 * Checks what a machine can check: accessibility in both themes, nothing wider than the
 * smallest phone, except in a table that scrolls by itself, and controls of 44 pixels for a
 * finger. The page is read from its top: the bar that stays there would otherwise cover a half of
 * what is under it.
 */
export async function checkScreen(page: Page) {
  const size = page.viewportSize()!;
  await page.evaluate(() => scrollTo(0, 0));
  const fullPage = await page.evaluate(
    (largest) =>
      document.documentElement.scrollHeight * devicePixelRatio < largest,
    LARGEST_PICTURE,
  );
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.evaluate(() => {
      const ends = document
        .getAnimations()
        .filter((one) => one.effect?.getTiming().iterations !== Infinity)
        .map((one) => one.finished.catch(() => null));
      return Promise.all(ends);
    });
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const found = violations.map(({ id, nodes }) => [
      id,
      nodes[0].html,
      nodes[0].failureSummary,
    ]);
    expect(found).toEqual([]);
    await test.info().attach(`${await page.title()} ${colorScheme}`, {
      body: await page.screenshot({ fullPage }),
      contentType: 'image/png',
    });
  }
  await resize(page, { width: 320, height: 700 });
  const wrong = await page.evaluate(() => {
    const nameOf = (one: Element) =>
      `${one.tagName} ${one.textContent?.trim()}`;
    const shown = [...document.querySelectorAll('body *')].filter((one) =>
      one.checkVisibility(),
    );
    const scrolls = (one: Element): boolean => {
      const parent = one.parentElement;
      if (!parent) return false;
      const isScrolled = /auto|scroll/.test(getComputedStyle(parent).overflowX);
      return isScrolled || scrolls(parent);
    };
    const isWide = (one: Element) =>
      one.getBoundingClientRect().right > 320.5 && !scrolls(one);
    const isSmall = (one: Element) => {
      const target = one.closest('label') ?? one;
      const { width, height } = target.getBoundingClientRect();
      const minimum = matchMedia('(pointer: coarse)').matches ? 44 : 24;
      const isControl = one.matches('button, input, .ae-btn');
      return isControl && width > 1 && height < minimum;
    };
    return {
      wide: shown.filter(isWide).map(nameOf),
      small: shown.filter(isSmall).map(nameOf),
    };
  });
  expect(wrong).toEqual({ wide: [], small: [] });
  await resize(page, size);
}

/**
 * Every test also fails when the page breaks the security rules of the server, calls another
 * site, or writes a password where it stays.
 */
export const test = base.extend<{ watch: void }>({
  watch: [
    async ({ context, baseURL }, use) => {
      const problems: string[] = [];
      context.on('console', (message) => {
        const text = message.text();
        if (/content.security.policy/i.test(text) || text.includes(PASSWORD))
          problems.push(text);
      });
      context.on('weberror', (error) => problems.push(String(error.error())));
      context.on('request', (request) => {
        const url = request.url();
        if (!url.startsWith(baseURL!) && !/^(data|blob):/.test(url))
          problems.push(`Other site: ${url}`);
      });
      context.on('page', (page) =>
        page.on('framenavigated', (frame) => {
          if (/password|code=/i.test(frame.url())) problems.push(frame.url());
        }),
      );
      await use();
      for (const page of context.pages()) {
        const stored = await page
          .evaluate(() =>
            JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
          )
          .catch(() => '');
        if (stored.includes(PASSWORD)) problems.push(stored);
      }
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };
