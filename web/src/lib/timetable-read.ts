import "server-only";
import type { PoolClient } from "pg";
import type { Actor } from "./access";
import { withActorSchool } from "./access";
import { clockTime } from "./setup-read";
import {
  chosenDay,
  findFreeHref,
  parseWeek,
  roomsAsButtons,
  shownTimetableVersion,
  timetableHref,
  weekDates,
  weekLabel,
  weekdayOf,
  type TimetableQuery,
  type TimetableVersionKind,
} from "./timetable";
import { addDays } from "./holiday-dates";
import { WEEKDAYS } from "./weekdays";
import { readSchedulingSnapshot } from "@/scheduling/db";
import { weekStart } from "@/scheduling/dates";
import { groupPublishChanges, publishChangeItems, type PublishChangeRow } from "./timetable-publish";

export type TimetableClass = {
  id: string;
  batchId: string;
  batchCode: string;
  course: string;
  teacher: string;
  background: string;
  text: string;
  date: string;
  slotId: string;
};

export type TimetableCell =
  | { kind: "class"; session: TimetableClass }
  | { kind: "free"; href: string }
  | { kind: "blocked" };

export type TimetableDay = {
  date: string;
  weekday: string;
  dayNumber: number;
  closed: boolean;
  holidayName: string | null;
  cells: TimetableCell[];
};

export type TimetableRoom = {
  id: string;
  name: string;
  number: number;
};

export type TimetableSlot = {
  id: string;
  start: string;
  end: string;
  label: string;
};

export type ClassDetail = {
  id: string;
  batchId: string;
  batchCode: string;
  course: string;
  teacher: string;
  room: string;
  date: string;
  time: string;
  dates: string[];
  students: string[];
  expectedStudents: number;
  locked: boolean;
};

export type PublishChange = {
  sentence: string;
};

export type TimetablePageData = {
  week: string;
  weekLabel: string;
  previousWeek: string;
  nextWeek: string;
  thisWeek: string;
  version: TimetableVersionKind;
  versionId: string | null;
  draftId: string | null;
  publishedId: string | null;
  rooms: TimetableRoom[];
  roomButtons: boolean;
  room: TimetableRoom | null;
  slots: TimetableSlot[];
  days: TimetableDay[];
  phoneDay: string;
  detail: ClassDetail | null;
  publishChanges: PublishChange[] | null;
  query: TimetableQuery;
};

type VersionRow = { id: string; status: string };

export async function readTimetablePage(
  actor: Actor & { schoolId: string },
  input: {
    week?: string;
    room?: string;
    version?: string;
    day?: string;
    session?: string;
    publish?: string;
    today: string;
  },
): Promise<TimetablePageData> {
  const versions = await listVersions(actor);
  const publishedId = versions.find((item) => item.status === "published")?.id ?? null;
  const draftId = versions.find((item) => item.status === "draft")?.id ?? null;
  const version = shownTimetableVersion(input.version, draftId);
  const versionId = version === "draft" ? draftId : publishedId;
  const thisWeek = parseWeek(undefined, input.today);
  let week = parseWeek(input.week, input.today);
  if (!input.week && versionId && !(await weekHasClass(actor, versionId, week))) {
    const nextDate = await nextClassDate(actor, versionId, addDays(week, 7));
    if (nextDate) week = weekStart(nextDate);
  }

  const rooms = await listRooms(actor);
  let room = rooms.find((item) => item.id === input.room) ?? rooms[0] ?? null;
  if (!input.room && versionId && room) {
    const used = await roomsWithClass(actor, versionId, week);
    room = rooms.find((item) => used.has(item.id)) ?? room;
  }
  const query: TimetableQuery = {
    week,
    room: room?.id ?? "",
    version,
    day: input.day,
  };

  if (!versionId || !room) {
    return emptyPage({
      week,
      thisWeek,
      version,
      versionId,
      draftId,
      publishedId,
      rooms,
      room,
      query,
      today: input.today,
      day: input.day,
    });
  }

  const snapshot = await readSchedulingSnapshot(actor, versionId);
  const slots = snapshot.slots.map((slot) => ({
    id: slot.id,
    start: clockTime(slot.startTime),
    end: clockTime(slot.endTime),
    label: `${clockTime(slot.startTime)}–${clockTime(slot.endTime)}`,
  }));
  const holidays = new Map(snapshot.holidays.map((item) => [item.date, item.name]));
  const closed = new Set(snapshot.settings.closedWeekdays);
  const sessions = await listWeekSessions(actor, versionId, room.id, week);
  const byPlace = new Map(sessions.map((session) => [`${session.date}:${session.slotId}`, session]));

  const days = weekDates(week).map((date) => {
    const holidayName = holidays.get(date) ?? null;
    const isClosed = closed.has(weekdayOf(date));
    const blocked = isClosed || Boolean(holidayName);
    return {
      date,
      weekday: WEEKDAYS[weekdayOf(date) - 1].label,
      dayNumber: Number(date.slice(8, 10)),
      closed: isClosed,
      holidayName,
      cells: slots.map((slot) => {
        const session = byPlace.get(`${date}:${slot.id}`);
        if (session) return { kind: "class" as const, session };
        if (blocked) return { kind: "blocked" as const };
        return {
          kind: "free" as const,
          href: findFreeHref({
            week,
            room: room.id,
            version,
            date,
            slot: slot.id,
          }),
        };
      }),
    };
  });

  const detail = input.session ? await readClassDetail(actor, versionId, input.session) : null;
  const publishChanges =
    input.publish === "1" && version === "draft" && publishedId
      ? await readPublishChanges(actor, publishedId, versionId)
      : input.publish === "1" && version === "draft"
        ? await readPublishChanges(actor, null, versionId)
        : null;

  return {
    week,
    weekLabel: weekLabel(week),
    previousWeek: addDays(week, -7),
    nextWeek: addDays(week, 7),
    thisWeek,
    version,
    versionId,
    draftId,
    publishedId,
    rooms,
    roomButtons: roomsAsButtons(rooms.length),
    room,
    slots,
    days,
    phoneDay: chosenDay(week, input.day, input.today),
    detail,
    publishChanges,
    query: { ...query, session: input.session, publish: input.publish === "1" },
  };
}

async function listVersions(actor: Actor & { schoolId: string }) {
  return withActorSchool(actor, async (client) => {
    const result = await client.query<VersionRow>(
      `select id, status from timetable_versions where school_id = $1 and status in ('published', 'draft')`,
      [actor.schoolId],
    );
    return result.rows;
  });
}

async function listRooms(actor: Actor & { schoolId: string }) {
  return withActorSchool(actor, async (client) => {
    const result = await client.query<TimetableRoom>(
      `select id, name, number from rooms where school_id = $1 and active = true order by number`,
      [actor.schoolId],
    );
    return result.rows;
  });
}

async function weekHasClass(actor: Actor & { schoolId: string }, versionId: string, week: string) {
  const end = addDays(week, 6);
  return withActorSchool(actor, async (client) => {
    const result = await client.query(
      `select 1 from sessions
       where school_id = $4 and version_id = $1 and status = 'planned' and date >= $2 and date <= $3
       limit 1`,
      [versionId, week, end, actor.schoolId],
    );
    return Boolean(result.rowCount);
  });
}

async function nextClassDate(actor: Actor & { schoolId: string }, versionId: string, fromDate: string) {
  return withActorSchool(actor, async (client) => {
    const result = await client.query<{ date: string }>(
      `select min(date)::text as date from sessions
       where school_id = $3 and version_id = $1 and status = 'planned' and date >= $2`,
      [versionId, fromDate, actor.schoolId],
    );
    return result.rows[0]?.date ?? null;
  });
}

async function roomsWithClass(actor: Actor & { schoolId: string }, versionId: string, week: string) {
  const end = addDays(week, 6);
  return withActorSchool(actor, async (client) => {
    const result = await client.query<{ room_id: string }>(
      `select distinct room_id from sessions
       where school_id = $4 and version_id = $1 and status = 'planned' and date >= $2 and date <= $3`,
      [versionId, week, end, actor.schoolId],
    );
    return new Set(result.rows.map((row) => row.room_id));
  });
}

async function listWeekSessions(
  actor: Actor & { schoolId: string },
  versionId: string,
  roomId: string,
  week: string,
) {
  const end = addDays(week, 6);
  return withActorSchool(actor, async (client) => {
    const result = await client.query<{
      id: string;
      batch_id: string;
      batch_code: string;
      course: string;
      teacher: string | null;
      background: string;
      text: string;
      date: string;
      slot_id: string;
    }>(
      `select s.id, s.batch_id, b.code as batch_code, c.name as course, t.name as teacher,
              c.background_colour as background, c.text_colour as text, s.date::text, s.slot_id
       from sessions s
       join batches b on b.id = s.batch_id
       join courses c on c.id = b.course_id
       left join teachers t on t.id = s.teacher_id
       where s.school_id = $5 and s.version_id = $1 and s.room_id = $2 and s.status = 'planned'
         and s.date >= $3 and s.date <= $4 and s.slot_id is not null`,
      [versionId, roomId, week, end, actor.schoolId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      batchId: row.batch_id,
      batchCode: row.batch_code,
      course: row.course,
      teacher: row.teacher ?? "No teacher yet",
      background: row.background,
      text: row.text,
      date: row.date,
      slotId: row.slot_id,
    }));
  });
}

export async function readClassDetail(
  actor: Actor & { schoolId: string },
  versionId: string,
  sessionId: string,
): Promise<ClassDetail | null> {
  return withActorSchool(actor, async (client) => {
    const session = await client.query<{
      id: string;
      batch_id: string;
      batch_code: string;
      course: string;
      teacher: string | null;
      room: string | null;
      date: string;
      start_time: string | null;
      end_time: string | null;
      expected_students: number;
      locked: boolean | null;
    }>(
      `select s.id, s.batch_id, b.code as batch_code, c.name as course, t.name as teacher,
              r.name as room, s.date::text, sl.start_time::text, sl.end_time::text, b.expected_students,
              p.locked
       from sessions s
       join batches b on b.id = s.batch_id
       join courses c on c.id = b.course_id
       left join teachers t on t.id = s.teacher_id
       left join rooms r on r.id = s.room_id
       left join time_slots sl on sl.id = s.slot_id
       left join placements p on p.version_id = s.version_id and p.batch_id = s.batch_id
       where s.id = $1 and s.school_id = $3 and s.version_id = $2 and s.status = 'planned'`,
      [sessionId, versionId, actor.schoolId],
    );
    const row = session.rows[0];
    if (!row) return null;
    const dates = await client.query<{ date: string }>(
      `select date::text from sessions where school_id = $3 and version_id = $1 and batch_id = $2 and status = 'planned' order by date`,
      [versionId, row.batch_id, actor.schoolId],
    );
    const students = await client.query<{ name: string }>(
      `select u.name
       from enrollments e
       join users u on u.id = e.student_user_id
       where e.school_id = $2 and e.batch_id = $1
       order by u.name`,
      [row.batch_id, actor.schoolId],
    );
    return {
      id: row.id,
      batchId: row.batch_id,
      batchCode: row.batch_code,
      course: row.course,
      teacher: row.teacher ?? "No teacher yet",
      room: row.room ?? "",
      date: row.date,
      time: row.start_time && row.end_time ? `${clockTime(row.start_time)}–${clockTime(row.end_time)}` : "",
      dates: dates.rows.map((item) => item.date),
      students: students.rows.map((item) => item.name),
      expectedStudents: row.expected_students,
      locked: Boolean(row.locked),
    };
  });
}

async function readPublishChanges(
  actor: Actor & { schoolId: string },
  publishedId: string | null,
  draftId: string,
): Promise<PublishChange[]> {
  return withActorSchool(actor, async (client) => {
    const published = publishedId ? await loadChangeRows(client, publishedId) : [];
    const draft = await loadChangeRows(client, draftId);
    return groupPublishChanges(publishChangeItems(published, draft));
  });
}

async function loadChangeRows(client: PoolClient, versionId: string) {
  const result = await client.query<PublishChangeRow>(
    `select s.batch_id, b.code as batch_code, c.name as course, s.date::text,
            coalesce(r.name, '') as room, t.name as teacher, coalesce(sl.start_time::text, '') as start_time
     from sessions s
     join batches b on b.id = s.batch_id
     join courses c on c.id = b.course_id
     left join rooms r on r.id = s.room_id
     left join teachers t on t.id = s.teacher_id
     left join time_slots sl on sl.id = s.slot_id
     where s.version_id = $1 and s.status = 'planned'
     order by s.date, sl.start_time`,
    [versionId],
  );
  return result.rows;
}

function emptyPage(input: {
  week: string;
  thisWeek: string;
  version: TimetableVersionKind;
  versionId: string | null;
  draftId: string | null;
  publishedId: string | null;
  rooms: TimetableRoom[];
  room: TimetableRoom | null;
  query: TimetableQuery;
  today: string;
  day?: string;
}): TimetablePageData {
  return {
    week: input.week,
    weekLabel: weekLabel(input.week),
    previousWeek: addDays(input.week, -7),
    nextWeek: addDays(input.week, 7),
    thisWeek: input.thisWeek,
    version: input.version,
    versionId: input.versionId,
    draftId: input.draftId,
    publishedId: input.publishedId,
    rooms: input.rooms,
    roomButtons: roomsAsButtons(input.rooms.length),
    room: input.room,
    slots: [],
    days: [],
    phoneDay: chosenDay(input.week, input.day, input.today),
    detail: null,
    publishChanges: null,
    query: input.query,
  };
}

export function pageHref(page: TimetablePageData, extra: Partial<TimetableQuery> = {}) {
  return timetableHref({
    week: extra.week ?? page.week,
    room: extra.room ?? page.room?.id ?? "",
    version: extra.version ?? page.version,
    day: extra.day,
    session: extra.session,
    publish: extra.publish,
    cancel: extra.cancel,
  });
}
