import { createServer } from "node:http";
import { gunzipSync } from "node:zlib";

/**
 * Stands for the solver, which is a separate service: it only speaks its protocol. It gives the
 * first free place to what has none, or pushes a few lessons: enough for a small gap. A test posts to /mode what
 * the next calculations do: "complete", "impossible", or "long" until somebody stops it.
 */

const CAPABILITIES = {
  engineVersion: "0.0.0",
  protocolVersions: ["1.0"],
  kinds: ["timetable"],
  preferences: [
    { code: "profile_gaps", weight: 10 },
    { code: "teacher_gaps", weight: 4 },
    { code: "teacher_days", weight: 4 },
    { code: "previous_changes", weight: 4 },
  ],
  protections: ["students", "teachers"],
  preparations: ["electives", "classes"],
  limits: {
    calculationSeconds: 1800,
    repairMilliseconds: 3000,
    requestBytes: 5_000_000,
    decompressedBytes: 20_000_000,
    sessions: 5000,
    teachers: 1000,
    groups: 2000,
    profiles: 5000,
    rooms: 1000,
    keptCalculations: 5,
  },
};

const MOST_PUSHES = 2;

const calculations = new Map();
let mode = "complete";

function listOwners({ teacherIds, groupIds }, { profiles }) {
  const pupils = profiles.filter((one) =>
    one.groupIds.some((id) => groupIds.includes(id)),
  );
  return [...teacherIds, ...pupils.map(({ id }) => id)];
}

const listKeys = (owners, { dayId, firstSlot, weekIds }, slotCount) =>
  owners.flatMap((owner) =>
    weekIds.flatMap((week) =>
      Array.from(
        { length: slotCount },
        (_, index) => `${owner} ${week} ${dayId} ${firstSlot + index}`,
      ),
    ),
  );

function listClosed({ teachers, groups, rooms, profiles, cycle }, pastSlots) {
  const closed = new Set(
    pastSlots.flatMap(({ dayId, slots }) =>
      slots.map((slot) => `${dayId} ${slot}`),
    ),
  );
  for (const { id, unavailable } of [...teachers, ...groups, ...rooms]) {
    const owners = [
      id,
      ...profiles
        .filter(({ groupIds }) => groupIds.includes(id))
        .map((profile) => profile.id),
    ];
    for (const { dayId, slots } of unavailable)
      for (const slot of slots)
        for (const owner of owners)
          for (const week of cycle)
            closed.add(`${owner} ${week.id} ${dayId} ${slot}`);
  }
  return closed;
}

/** Null alone for a lesson that needs no room */
const listRooms = ({ rooms }, { roomTypeId }) =>
  roomTypeId
    ? rooms
        .filter(({ typeIds }) => typeIds.includes(roomTypeId))
        .map(({ id }) => id)
    : [null];

function* listPlaces(problem, session) {
  const { days, cycle } = problem;
  const { slotCount, frequency } = session;
  const weeks =
    frequency.kind === "everyWeek"
      ? [cycle.map(({ id }) => id)]
      : frequency.weekIds.map((id) => [id]);
  const roomIds = listRooms(problem, session);
  for (const { id: dayId, slots } of days)
    for (
      let firstSlot = 0;
      firstSlot + slotCount <= slots.length;
      firstSlot++
    ) {
      const used = slots.slice(firstSlot, firstSlot + slotCount - 1);
      if (used.some(({ breakAfter }) => breakAfter)) continue;
      for (const weekIds of weeks)
        for (const roomId of roomIds)
          yield { dayId, firstSlot, weekIds, roomId };
    }
}

/** Only one room for each time, the one that the fewest lessons keep: there would be too much to try. */
function keepOneRoom(places) {
  const best = new Map();
  for (const one of places) {
    const { dayId, firstSlot, weekIds } = one.place;
    const time = `${dayId} ${firstSlot} ${weekIds}`;
    const known = best.get(time);
    if (!known || one.blockers.length < known.blockers.length)
      best.set(time, one);
  }
  return [...best.values()];
}

/**
 * Keeps what has a place of its own, and gives one to the others: the first free one, or that of
 * lessons that can go elsewhere. The order of the lessons changes with their identifiers, and some
 * orders lead nowhere: the others are tried too.
 */
function complete(problem, kept, pastSlots = []) {
  const closed = listClosed(problem, pastSlots);
  const sessions = new Map(problem.sessions.map((one) => [one.id, one]));
  const locked = new Set(problem.locks.map(({ sessionId }) => sessionId));
  const placed = new Map();
  const taken = new Map();
  const keysOf = (id, place) => {
    const { slotCount, ...session } = sessions.get(id);
    const owners = listOwners(session, problem);
    const present = place.roomId ? [...owners, place.roomId] : owners;
    return listKeys(present, place, slotCount);
  };
  const add = (id, place) => {
    placed.set(id, place);
    for (const key of keysOf(id, place)) taken.set(key, id);
  };
  const remove = (id) => {
    for (const key of keysOf(id, placed.get(id))) taken.delete(key);
    placed.delete(id);
  };
  const isOpen = (id, place) =>
    !keysOf(id, place).some((key) => closed.has(key)) &&
    !Array.from({ length: sessions.get(id).slotCount }).some((_, index) =>
      closed.has(`${place.dayId} ${place.firstSlot + index}`),
    );
  const listTaken = (keys) =>
    new Set(keys.filter((key) => taken.has(key)).map((key) => taken.get(key)));
  const listBlockers = (id, place) => listTaken(keysOf(id, place));
  const known = new Map();
  const listOpen = (id) => {
    if (!known.has(id)) {
      const open = [...listPlaces(problem, sessions.get(id))]
        .filter((place) => isOpen(id, place))
        .map((place) => ({ place, keys: keysOf(id, place) }));
      known.set(id, open);
    }
    return known.get(id);
  };
  const settle = (id, pushes, moving = new Set()) => {
    const possible = listOpen(id)
      .map(({ place, keys }) => ({ place, blockers: [...listTaken(keys)] }))
      .filter(({ blockers }) =>
        blockers.every((one) => !locked.has(one) && !moving.has(one)),
      );
    const places = keepOneRoom(possible).sort(
      (one, other) => one.blockers.length - other.blockers.length,
    );
    for (const { place, blockers } of places) {
      if (blockers.length > pushes) return false;
      const before = blockers.map((one) => [one, placed.get(one)]);
      const history = new Map(placed);
      blockers.forEach(remove);
      add(id, place);
      const together = new Set([...moving, id]);
      const isDone = before.every(([one]) =>
        settle(one, pushes - blockers.length, together),
      );
      if (isDone) return true;
      restore(history);
    }
    return false;
  };
  const restore = (history) => {
    for (const [id, place] of placed) if (history.get(id) !== place) remove(id);
    for (const [id, place] of history) if (!placed.has(id)) add(id, place);
  };

  const withRoom = (id, { roomId, ...place }) => {
    const session = sessions.get(id);
    const isFree = (one) =>
      !one ||
      listKeys([one], place, session.slotCount).every((key) => !taken.has(key));
    const found = (roomId ? [roomId] : listRooms(problem, session)).find(
      isFree,
    );
    return { ...place, roomId: found ?? roomId ?? null };
  };
  const isLocked = ({ sessionId }) => locked.has(sessionId);
  for (const { sessionId, ...place } of kept.filter(isLocked))
    add(sessionId, withRoom(sessionId, place));
  for (const { sessionId, ...place } of kept.filter((one) => !isLocked(one))) {
    const isRoomMissing = sessions.get(sessionId).roomTypeId && !place.roomId;
    if (!isRoomMissing && !listBlockers(sessionId, place).size)
      add(sessionId, place);
  }
  const start = new Map(placed);
  const left = problem.sessions.filter(({ id }) => !placed.has(id));
  const tryOrder = (first, pushes) => {
    restore(start);
    const order = [...left.slice(first), ...left.slice(0, first)];
    return order.filter(({ id }) => settle(id, pushes));
  };
  let added = [];
  for (const pushes of [MOST_PUSHES, MOST_PUSHES + 1])
    for (let first = 0; first < left.length; first++) {
      if (added.length === left.length) break;
      added = tryOrder(first, pushes);
    }
  const placements = [...placed].map(([sessionId, place]) => ({
    sessionId,
    ...place,
  }));
  return { placements, added, isWhole: added.length === left.length };
}

function solve({ mode: asked, problem, previousTimetable }) {
  if (asked === "impossible") {
    const { sessions, teachers } = problem;
    const [teacher] = teachers;
    const own = sessions.filter(({ teacherIds }) =>
      teacherIds.includes(teacher.id),
    );
    return {
      outcome: "impossible",
      placements: [],
      explanations: [
        {
          code: "teacher_overloaded",
          proven: true,
          sessionIds: own.map(({ id }) => id),
          resourceIds: [teacher.id],
          rules: [],
          values: { required: 21, available: 18 },
        },
      ],
    };
  }
  const { placements, isWhole } = complete(problem, previousTimetable);
  const isComplete = asked === "complete" && isWhole;
  return {
    outcome: isComplete ? "complete" : "undecided",
    placements: asked === "long" ? problem.locks : placements,
    explanations: [],
  };
}

function repair({ problem, currentTimetable, pastSlots }) {
  const { placements, added, isWhole } = complete(
    problem,
    currentTimetable,
    pastSlots,
  );
  if (mode === "impossible" || !isWhole || !added.length)
    return { outcome: "notFoundInTime", proposals: [] };
  const before = new Map(currentTimetable.map((one) => [one.sessionId, one]));
  const moved = placements.filter(({ sessionId, dayId, firstSlot, roomId }) => {
    const old = before.get(sessionId);
    const isSame =
      old?.dayId === dayId &&
      old.firstSlot === firstSlot &&
      (old.roomId ?? null) === (roomId ?? null);
    return !isSame;
  });
  const movedSessionIds = moved.map(({ sessionId }) => sessionId);
  return {
    outcome: "found",
    proposals: [{ movedSessionIds, placements: moved, scoreChange: 0 }],
  };
}

/** One group of each subject in the block of its rank: enough for a few pupils who chose the same. */
function makeElectives({ blocks, subjects, choices }) {
  const groups = subjects.map(({ id }, rank) => ({
    subjectId: id,
    block: rank % blocks,
  }));
  const shares = choices.map(({ id, size, subjectIds }) => {
    const ranks = subjectIds.map((subjectId) =>
      groups.findIndex((group) => group.subjectId === subjectId),
    );
    const used = new Set(ranks.map((rank) => groups[rank].block));
    const isPossible = used.size === ranks.length;
    return { choiceId: id, size, groups: isPossible ? ranks : [] };
  });
  return { groups, shares };
}

/** Each pupil who can move goes in the next class. */
function makeClasses({ classes, students }) {
  const placements = students.map(({ id, lockedClassId }, rank) => ({
    studentId: id,
    classId: lockedClassId ?? classes[rank % classes.length].id,
  }));
  return { placements };
}

function answer(method, path, text) {
  if (path === "/mode") {
    mode = text;
    return [204];
  }
  if (path === "/v1/capabilities") return [200, CAPABILITIES];
  if (path === "/v1/checks") return [200, { explanations: [] }];
  if (path === "/v1/electives") return [200, makeElectives(JSON.parse(text))];
  if (path === "/v1/classes") return [200, makeClasses(JSON.parse(text))];
  if (path === "/v1/repairs") return [200, repair(JSON.parse(text))];
  if (path === "/v1/calculations") {
    const { id, problem, previousTimetable } = JSON.parse(text);
    calculations.set(id, {
      mode,
      problem,
      previousTimetable,
      isOver: mode !== "long",
    });
    return [202, { id }];
  }
  const [, , , id, action] = path.split("/");
  const known = calculations.get(id);
  if (!known) return [404, { code: "not_found", errors: [] }];
  if (method === "DELETE") {
    calculations.delete(id);
    return [204];
  }
  if (action === "stop") {
    known.isOver = true;
    return [200, { id }];
  }
  if (action === "result") return [200, solve(known)];
  const status = known.isOver ? "finished" : "running";
  const best = { unplacedCount: 3 };
  return [200, { id, revision: 1, status, stage: "placing", best }];
}

createServer(async (request, response) => {
  const parts = [];
  for await (const part of request) parts.push(part);
  const raw = Buffer.concat(parts);
  const isPacked = request.headers["content-encoding"] === "gzip";
  const text = (isPacked ? gunzipSync(raw) : raw).toString("utf8");
  const [status, body] = answer(request.method, request.url, text);
  response
    .writeHead(status, { "content-type": "application/json" })
    .end(body && JSON.stringify(body));
}).listen(Number(process.argv[2]), "127.0.0.1");
