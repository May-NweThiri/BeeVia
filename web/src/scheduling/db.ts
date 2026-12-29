import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { canWrite, type Actor } from "@/lib/access";
import { pool } from "@/lib/db";
import { withSchool } from "acadehive-db";
import { checkPlacement } from "./check";
import { courseRuleProblems, type CourseRule } from "./course-rules";
import { makeSessionDates, slotHours } from "./dates";
import { findFree, type FindFreeInput } from "./find-free";
import { problemSentence } from "./messages";
import type {
  HolidayInfo,
  PlacementProblem,
  RoomInfo,
  SchoolSchedulingSettings,
  SessionInfo,
  SlotInfo,
  TeacherInfo,
} from "./types";

export class SchedulingError extends Error {}

export type SavePlacementInput = {
  versionId: string;
  batchId: string;
  teacherId: string;
  roomId: string;
  slotId: string;
  weekdays: number[];
};

function refuse(message: string): never {
  throw new SchedulingError(message);
}

function requireAdminWrite(actor: Actor) {
  if (actor.role !== "admin" || !actor.schoolId) refuse("You cannot change this school.");
  if (!canWrite(actor)) refuse("This school is paused. You can read, but you cannot make changes.");
}

async function withAdmin<T>(actor: Actor, work: (client: PoolClient) => Promise<T>) {
  requireAdminWrite(actor);
  return withSchool(pool, actor.schoolId!, work, actor.userId);
}

async function audit(client: PoolClient, actor: Actor, action: string, subject: string) {
  await client.query(
    `insert into audit_log (school_id, actor_user_id, action, subject) values ($1, $2, $3, $4)`,
    [actor.schoolId, actor.userId, action, subject],
  );
}

export async function readSchedulingSnapshot(actor: Actor, versionId: string) {
  if (!actor.schoolId) refuse("You cannot open this page.");
  return withSchool(pool, actor.schoolId, (client) => loadSnapshot(client, versionId), actor.userId);
}

export async function findFreeForSchool(
  actor: Actor,
  versionId: string,
  dates: string[],
  slotId: string,
) {
  const snapshot = await readSchedulingSnapshot(actor, versionId);
  const slot = snapshot.slots.find((item) => item.id === slotId);
  if (!slot) refuse("Please choose a slot.");
  const input: FindFreeInput = {
    dates,
    slot,
    teachers: snapshot.teachers,
    rooms: snapshot.rooms,
    sessions: snapshot.sessions,
    settings: snapshot.settings,
    holidays: snapshot.holidays,
  };
  return findFree(input);
}

export async function savePlacement(actor: Actor, input: SavePlacementInput) {
  try {
    return await withAdmin(actor, async (client) => {
      await lockRows(client, input.teacherId, input.roomId);
      const snapshot = await loadSnapshot(client, input.versionId);
      if (snapshot.versionStatus !== "draft" && snapshot.versionStatus !== "published") {
        refuse("You can change only a draft or published timetable.");
      }
      const problems = problemsForSave(snapshot, input);
      if (problems.length) refuse(problems.map(problemSentence).join(" "));
      const dates = datesForSave(snapshot, input);
      await writePlacement(client, actor.schoolId!, input, dates);
      await audit(client, actor, "save", `placement ${input.batchId}`);
      return { dates };
    });
  } catch (error) {
    if (isUniqueClash(error)) refuse("Someone else saved a class at the same time. Please try again.");
    throw error;
  }
}

export async function publishVersion(actor: Actor, versionId: string) {
  return withAdmin(actor, async (client) => {
    await client.query(`select id from timetable_versions where id = $1 and school_id = $2 for update`, [
      versionId,
      actor.schoolId,
    ]);
    const snapshot = await loadSnapshot(client, versionId);
    if (snapshot.versionStatus !== "draft") refuse("You can publish only a draft timetable.");
    const problems = clashesInVersion(snapshot);
    if (problems.length) refuse(problems.map(problemSentence).join(" "));
    await client.query(
      `update timetable_versions set status = 'archived' where school_id = $1 and status = 'published'`,
      [actor.schoolId],
    );
    const published = await client.query(
      `update timetable_versions set status = 'published', published_at = now()
       where id = $1 and school_id = $2 and status = 'draft'`,
      [versionId, actor.schoolId],
    );
    if (published.rowCount !== 1) refuse("You can publish only a draft timetable.");
    await audit(client, actor, "save", `publish ${versionId}`);
  });
}

export async function copyPublishedToDraft(actor: Actor) {
  return withAdmin(actor, async (client) => {
    const draft = await client.query(`select id from timetable_versions where school_id = $1 and status = 'draft'`, [
      actor.schoolId,
    ]);
    if (draft.rowCount) refuse("A draft timetable already exists.");
    const published = await client.query<{ id: string; name: string }>(
      `select id, name from timetable_versions where school_id = $1 and status = 'published' for update`,
      [actor.schoolId],
    );
    if (!published.rowCount) refuse("There is no published timetable to copy.");
    const draftId = randomUUID();
    await client.query(
      `insert into timetable_versions (id, school_id, name, status, created_by)
       values ($1, $2, $3, 'draft', $4)`,
      [draftId, actor.schoolId, `${published.rows[0].name} draft`, actor.userId],
    );
    await client.query(
      `insert into placements (school_id, version_id, batch_id, teacher_id, room_id, slot_id, weekdays, locked, unplaced_reason)
       select school_id, $1, batch_id, teacher_id, room_id, slot_id, weekdays, locked, unplaced_reason
       from placements where school_id = $2 and version_id = $3`,
      [draftId, actor.schoolId, published.rows[0].id],
    );
    await client.query(
      `insert into sessions (school_id, version_id, batch_id, date, slot_id, teacher_id, room_id, status, moved_from_date)
       select school_id, $1, batch_id, date, slot_id, teacher_id, room_id, status, moved_from_date
       from sessions where school_id = $2 and version_id = $3`,
      [draftId, actor.schoolId, published.rows[0].id],
    );
    await audit(client, actor, "add", `draft ${draftId}`);
    return { versionId: draftId };
  });
}

export async function cancelSession(actor: Actor, sessionId: string) {
  return withAdmin(actor, async (client) => {
    const session = await client.query<{ version_id: string; status: string }>(
      `select s.version_id, s.status
       from sessions s
       join timetable_versions v on v.id = s.version_id
       where s.id = $1 and s.school_id = current_setting('app.current_school_id')::uuid`,
      [sessionId],
    );
    if (!session.rowCount) refuse("You cannot change this school.");
    const snapshot = await loadSnapshot(client, session.rows[0].version_id);
    if (snapshot.versionStatus !== "draft" && snapshot.versionStatus !== "published") {
      refuse("You can change only a draft or published timetable.");
    }
    if (session.rows[0].status !== "planned") refuse("This class is already cancelled.");
    const updated = await client.query(
      `update sessions set status = 'cancelled'
       where id = $1 and school_id = current_setting('app.current_school_id')::uuid and status = 'planned'`,
      [sessionId],
    );
    if (updated.rowCount !== 1) refuse("This class is already cancelled.");
    await audit(client, actor, "save", `cancel session ${sessionId}`);
  });
}

type Snapshot = {
  versionStatus: string;
  settings: SchoolSchedulingSettings;
  holidays: HolidayInfo[];
  teachers: TeacherInfo[];
  rooms: RoomInfo[];
  slots: SlotInfo[];
  courses: (CourseRule & { sessionsPerWeek: number })[];
  sessions: SessionInfo[];
  batches: {
    id: string;
    code: string;
    courseId: string;
    startDate: string;
    totalSessions: number;
    expectedStudents: number;
  }[];
};

async function lockRows(client: PoolClient, teacherId: string, roomId: string) {
  const teacher = await client.query(
    `select id from teachers where id = $1 and school_id = current_setting('app.current_school_id')::uuid for update`,
    [teacherId],
  );
  if (!teacher.rowCount) refuse("You cannot change this school.");
  const room = await client.query(
    `select id from rooms where id = $1 and school_id = current_setting('app.current_school_id')::uuid for update`,
    [roomId],
  );
  if (!room.rowCount) refuse("You cannot change this school.");
}

async function loadSnapshot(client: PoolClient, versionId: string): Promise<Snapshot> {
  const version = await client.query<{ status: string }>(
    `select status from timetable_versions where id = $1 and school_id = current_setting('app.current_school_id')::uuid`,
    [versionId],
  );
  if (!version.rowCount) refuse("You cannot change this school.");

  const settingsRow = await client.query<{ closed_weekdays: number[]; max_teaching_days_per_week: number }>(
    `select closed_weekdays, max_teaching_days_per_week from school_settings
     where school_id = current_setting('app.current_school_id')::uuid`,
  );
  const school = await client.query<{ region: string }>(
    `select region from schools where id = current_setting('app.current_school_id')::uuid`,
  );
  const holidays = await client.query<HolidayInfo>(
    `select h.date::text as date, h.name
     from holidays h
     where h.region = $1 and h.school_id = current_setting('app.current_school_id')::uuid
       and h.confirmed = true
     order by h.date`,
    [school.rows[0]?.region ?? ""],
  );
  const teachers = await client.query<{
    id: string;
    name: string;
    weekly_hour_limit: string;
    can_teach_evenings: boolean;
  }>(
    `select id, name, weekly_hour_limit::text, can_teach_evenings from teachers
     where school_id = current_setting('app.current_school_id')::uuid and active = true and paused = false
     order by name`,
  );
  const availability = await client.query<{ teacher_id: string; weekday: number }>(
    `select teacher_id, weekday from teacher_availability
     where school_id = current_setting('app.current_school_id')::uuid`,
  );
  const teacherCourses = await client.query<{ teacher_id: string; course_id: string }>(
    `select teacher_id, course_id from teacher_courses
     where school_id = current_setting('app.current_school_id')::uuid`,
  );
  const rooms = await client.query<RoomInfo>(
    `select id, name, seats from rooms
     where school_id = current_setting('app.current_school_id')::uuid and active = true
     order by number`,
  );
  const slots = await client.query<{
    id: string;
    start_time: string;
    end_time: string;
    is_evening: boolean;
  }>(
    `select id, start_time::text, end_time::text, is_evening from time_slots
     where school_id = current_setting('app.current_school_id')::uuid and active = true
     order by sort_order`,
  );
  const sessions = await client.query<{
    date: string;
    slot_id: string | null;
    teacher_id: string | null;
    teacher_name: string | null;
    room_id: string | null;
    room_name: string | null;
    batch_id: string;
    batch_code: string;
    start_time: string | null;
    end_time: string | null;
  }>(
    `select s.date::text, s.slot_id, s.teacher_id, t.name as teacher_name, s.room_id, r.name as room_name,
            s.batch_id, b.code as batch_code, sl.start_time::text, sl.end_time::text
     from sessions s
     join batches b on b.id = s.batch_id
     left join teachers t on t.id = s.teacher_id
     left join rooms r on r.id = s.room_id
     left join time_slots sl on sl.id = s.slot_id
     where s.school_id = current_setting('app.current_school_id')::uuid and s.version_id = $1 and s.status = 'planned'`,
    [versionId],
  );
  const courseRows = await client.query<{
    id: string;
    sessions_per_week: number;
    allowed_weekdays: number[];
  }>(
    `select id, sessions_per_week, allowed_weekdays from courses
     where school_id = current_setting('app.current_school_id')::uuid and active = true`,
  );
  const allowedSlots = await client.query<{ course_id: string; slot_id: string }>(
    `select course_id, slot_id from course_allowed_slots
     where school_id = current_setting('app.current_school_id')::uuid`,
  );
  const exceptions = await client.query<{
    course_id: string;
    end_date: string;
    weekdays: number[];
    slot_ids: string[];
  }>(
    `select course_id, end_date::text, weekdays, slot_ids from course_exceptions
     where school_id = current_setting('app.current_school_id')::uuid`,
  );
  const batches = await client.query<{
    id: string;
    code: string;
    course_id: string;
    start_date: string;
    total_sessions: number;
    expected_students: number;
  }>(
    `select id, code, course_id, start_date::text, total_sessions, expected_students from batches
     where school_id = current_setting('app.current_school_id')::uuid and active = true`,
  );

  return {
    versionStatus: version.rows[0].status,
    settings: {
      closedWeekdays: settingsRow.rows[0]?.closed_weekdays ?? [],
      maxTeachingDaysPerWeek: settingsRow.rows[0]?.max_teaching_days_per_week ?? 1,
    },
    holidays: holidays.rows,
    teachers: teachers.rows.map((teacher) => ({
      id: teacher.id,
      name: teacher.name,
      weeklyHourLimit: Number(teacher.weekly_hour_limit),
      canTeachEvenings: teacher.can_teach_evenings,
      availableWeekdays: availability.rows.filter((row) => row.teacher_id === teacher.id).map((row) => row.weekday),
      courseIds: teacherCourses.rows.filter((row) => row.teacher_id === teacher.id).map((row) => row.course_id),
    })),
    rooms: rooms.rows,
    slots: slots.rows.map((slot) => ({
      id: slot.id,
      startTime: slot.start_time,
      endTime: slot.end_time,
      isEvening: slot.is_evening,
    })),
    courses: courseRows.rows.map((course) => ({
      id: course.id,
      sessionsPerWeek: course.sessions_per_week,
      allowedWeekdays: course.allowed_weekdays ?? [],
      allowedSlotIds: allowedSlots.rows.filter((row) => row.course_id === course.id).map((row) => row.slot_id),
      exceptions: exceptions.rows
        .filter((row) => row.course_id === course.id)
        .map((row) => ({ endDate: row.end_date, weekdays: row.weekdays ?? [], slotIds: row.slot_ids ?? [] })),
    })),
    sessions: sessions.rows.map((session) => ({
      date: session.date,
      slotId: session.slot_id,
      teacherId: session.teacher_id,
      teacherName: session.teacher_name,
      roomId: session.room_id,
      roomName: session.room_name,
      batchId: session.batch_id,
      batchCode: session.batch_code,
      hours: session.start_time && session.end_time ? slotHours(session.start_time, session.end_time) : 0,
    })),
    batches: batches.rows.map((batch) => ({
      id: batch.id,
      code: batch.code,
      courseId: batch.course_id,
      startDate: batch.start_date,
      totalSessions: batch.total_sessions,
      expectedStudents: batch.expected_students,
    })),
  };
}

function datesForSave(snapshot: Snapshot, input: SavePlacementInput) {
  const batch = snapshot.batches.find((item) => item.id === input.batchId);
  if (!batch) refuse("You cannot change this school.");
  return makeSessionDates({
    startDate: batch.startDate,
    weekdays: input.weekdays,
    totalSessions: batch.totalSessions,
    closedWeekdays: snapshot.settings.closedWeekdays,
    holidays: snapshot.holidays.map((item) => item.date),
  });
}

function problemsForSave(snapshot: Snapshot, input: SavePlacementInput) {
  const teacher = snapshot.teachers.find((item) => item.id === input.teacherId);
  const room = snapshot.rooms.find((item) => item.id === input.roomId);
  const slot = snapshot.slots.find((item) => item.id === input.slotId);
  const batch = snapshot.batches.find((item) => item.id === input.batchId);
  if (!teacher || !room || !slot || !batch) refuse("You cannot change this school.");
  const dates = datesForSave(snapshot, input);
  const problems = checkPlacement({
    teacher,
    room,
    courseId: batch.courseId,
    dates,
    slot,
    students: batch.expectedStudents,
    settings: snapshot.settings,
    holidays: snapshot.holidays,
    sessions: snapshot.sessions,
    ignoreBatchId: batch.id,
  });
  const course = snapshot.courses.find((item) => item.id === batch.courseId);
  if (course && courseRuleProblems(course, slot.id, dates).length) {
    refuse("This course does not allow that day or time.");
  }
  return problems;
}

function clashesInVersion(snapshot: Snapshot) {
  const problems: PlacementProblem[] = [];
  for (const batch of snapshot.batches) {
    const placed = snapshot.sessions.filter((session) => session.batchId === batch.id);
    if (!placed.length) continue;
    const teacher = snapshot.teachers.find((item) => item.id === placed[0].teacherId);
    const room = snapshot.rooms.find((item) => item.id === placed[0].roomId);
    const slot = snapshot.slots.find((item) => item.id === placed[0].slotId);
    if (!teacher || !room || !slot) continue;
    problems.push(
      ...checkPlacement({
        teacher,
        room,
        courseId: batch.courseId,
        dates: placed.map((session) => session.date),
        slot,
        students: batch.expectedStudents,
        settings: snapshot.settings,
        holidays: snapshot.holidays,
        sessions: snapshot.sessions,
        ignoreBatchId: batch.id,
      }),
    );
  }
  return problems;
}

async function writePlacement(
  client: PoolClient,
  schoolId: string,
  input: SavePlacementInput,
  dates: string[],
) {
  await client.query(
    `insert into placements (school_id, version_id, batch_id, teacher_id, room_id, slot_id, weekdays, unplaced_reason)
     values ($1, $2, $3, $4, $5, $6, $7, null)
     on conflict (school_id, version_id, batch_id) do update
       set teacher_id = excluded.teacher_id, room_id = excluded.room_id, slot_id = excluded.slot_id,
           weekdays = excluded.weekdays, unplaced_reason = null`,
    [schoolId, input.versionId, input.batchId, input.teacherId, input.roomId, input.slotId, input.weekdays],
  );
  await client.query(`delete from sessions where school_id = $1 and version_id = $2 and batch_id = $3`, [
    schoolId,
    input.versionId,
    input.batchId,
  ]);
  for (const date of dates) {
    await client.query(
      `insert into sessions (school_id, version_id, batch_id, date, slot_id, teacher_id, room_id, status)
       values ($1, $2, $3, $4, $5, $6, $7, 'planned')`,
      [schoolId, input.versionId, input.batchId, date, input.slotId, input.teacherId, input.roomId],
    );
  }
}

export type SaveOneClassInput = {
  versionId: string;
  batchId: string;
  teacherId: string;
  roomId: string;
  slotId: string;
  date: string;
  sessionId?: string;
};

export async function saveOneClass(actor: Actor, input: SaveOneClassInput) {
  try {
    return await withAdmin(actor, async (client) => {
      await lockRows(client, input.teacherId, input.roomId);
      const snapshot = await loadSnapshot(client, input.versionId);
      if (snapshot.versionStatus !== "draft" && snapshot.versionStatus !== "published") {
        refuse("You can change only a draft or published timetable.");
      }
      const teacher = snapshot.teachers.find((item) => item.id === input.teacherId);
      const room = snapshot.rooms.find((item) => item.id === input.roomId);
      const slot = snapshot.slots.find((item) => item.id === input.slotId);
      const batch = snapshot.batches.find((item) => item.id === input.batchId);
      if (!teacher || !room || !slot || !batch) refuse("You cannot change this school.");
      if (input.sessionId) {
        const current = await client.query(
          `select id from sessions where id = $1 and school_id = $2 and version_id = $3 and batch_id = $4 and status = 'planned'`,
          [input.sessionId, actor.schoolId, input.versionId, input.batchId],
        );
        if (!current.rowCount) refuse("You cannot change this school.");
      } else {
        const already = snapshot.sessions.find((session) => session.batchId === batch.id && session.date === input.date);
        if (already) refuse("This batch already has a class that day.");
      }
      const problems = checkPlacement({
        teacher,
        room,
        courseId: batch.courseId,
        dates: [input.date],
        slot,
        students: batch.expectedStudents,
        settings: snapshot.settings,
        holidays: snapshot.holidays,
        sessions: snapshot.sessions,
        ignoreBatchId: input.sessionId ? batch.id : undefined,
      });
      if (problems.length) refuse(problems.map(problemSentence).join(" "));
      if (input.sessionId) {
        await client.query(
          `update sessions
           set date = $2, slot_id = $3, teacher_id = $4, room_id = $5,
               moved_from_date = case when date = $2 then moved_from_date else date end
           where id = $1 and school_id = $6`,
          [input.sessionId, input.date, input.slotId, input.teacherId, input.roomId, actor.schoolId],
        );
      } else {
        await client.query(
          `insert into sessions (school_id, version_id, batch_id, date, slot_id, teacher_id, room_id, status)
           values ($1, $2, $3, $4, $5, $6, $7, 'planned')`,
          [actor.schoolId, input.versionId, input.batchId, input.date, input.slotId, input.teacherId, input.roomId],
        );
      }
      await audit(client, actor, "save", `session ${input.batchId} ${input.date}`);
      return { date: input.date };
    });
  } catch (error) {
    if (isUniqueClash(error)) refuse("Someone else saved a class at the same time. Please try again.");
    throw error;
  }
}

function isUniqueClash(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "23505");
}
