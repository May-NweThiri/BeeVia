import "server-only";
import { randomUUID } from "node:crypto";
import { canWrite, withActorSchool, type Actor } from "./access";
import { daysPhrase } from "./add-class-days";
import { batchCanBeUsed, listBatches, readSchoolIdentity } from "./setup-read";
import { todayInZone } from "./holiday-dates";
import { saveBatch, SetupError } from "./setup-save";
import { sessionsBetween } from "@/scheduling/dates";
import {
  copyPublishedToDraft,
  readSchedulingSnapshot,
  savePlacement,
  SchedulingError,
} from "@/scheduling/db";

export class AddClassError extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}

export type AddClassInput = {
  courseId: string;
  batchId: string;
  newBatchCode: string;
  startDate: string;
  endDate: string;
  expectedStudents: string;
  teacherId: string;
  roomId: string;
  slotId: string;
  weekdays: number[];
};

function refuse(message: string, field?: string): never {
  throw new AddClassError(message, field);
}

function isUnique(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "23505");
}

async function draftVersionId(actor: Actor & { schoolId: string }) {
  const existing = await withActorSchool(actor, async (client) => {
    const result = await client.query<{ id: string }>(
      `select id from timetable_versions where school_id = $1 and status = 'draft'`,
      [actor.schoolId],
    );
    return result.rows[0]?.id ?? null;
  });
  if (existing) return existing;
  try {
    const draft = await copyPublishedToDraft(actor);
    return draft.versionId;
  } catch (error) {
    if (error instanceof SchedulingError && error.message === "A draft timetable already exists.") {
      const again = await withActorSchool(actor, async (client) => {
        const result = await client.query<{ id: string }>(
          `select id from timetable_versions where school_id = $1 and status = 'draft'`,
          [actor.schoolId],
        );
        return result.rows[0]?.id ?? null;
      });
      if (again) return again;
    }
    if (!(error instanceof SchedulingError) || error.message !== "There is no published timetable to copy.") throw error;
  }
  const draftId = randomUUID();
  await withActorSchool(actor, async (client) => {
    await client.query(
      `insert into timetable_versions (id, school_id, name, status, created_by)
       values ($1, $2, 'Draft', 'draft', $3)`,
      [draftId, actor.schoolId, actor.userId],
    );
  });
  return draftId;
}

export type DraftClass = {
  batchId: string;
  batchCode: string;
  courseId: string;
  course: string;
  teacherId: string;
  teacher: string;
  roomId: string;
  room: string;
  slotId: string;
  time: string;
  weekdays: number[];
};

async function workingVersionId(actor: Actor & { schoolId: string }) {
  return withActorSchool(actor, async (client) => {
    const draft = await client.query<{ id: string }>(
      `select id from timetable_versions where school_id = $1 and status = 'draft'`,
      [actor.schoolId],
    );
    if (draft.rows[0]) return draft.rows[0].id;
    const published = await client.query<{ id: string }>(
      `select id from timetable_versions where school_id = $1 and status = 'published'`,
      [actor.schoolId],
    );
    return published.rows[0]?.id ?? null;
  });
}

export async function listDraftClasses(actor: Actor) {
  if (actor.role !== "admin" || !actor.schoolId) refuse("You cannot change this school.");
  const admin = actor as Actor & { schoolId: string };
  const versionId = await workingVersionId(admin);
  if (!versionId) return [];
  return withActorSchool(admin, async (client) => {
    const result = await client.query<{
      batch_id: string;
      batch_code: string;
      course_id: string;
      course: string;
      teacher_id: string;
      teacher: string;
      room_id: string;
      room: string;
      slot_id: string;
      start_time: string;
      end_time: string;
      weekdays: number[];
    }>(
      `select p.batch_id, b.code as batch_code, c.id as course_id, c.name as course,
              p.teacher_id, t.name as teacher, p.room_id, r.name as room, p.slot_id,
              sl.start_time::text, sl.end_time::text, p.weekdays
       from placements p
       join batches b on b.id = p.batch_id
       join courses c on c.id = b.course_id
       join teachers t on t.id = p.teacher_id
       join rooms r on r.id = p.room_id
       join time_slots sl on sl.id = p.slot_id
       where p.school_id = $2 and p.version_id = $1 and p.teacher_id is not null
       order by c.name, b.code`,
      [versionId, admin.schoolId],
    );
    return result.rows.map((row) => ({
      batchId: row.batch_id,
      batchCode: row.batch_code,
      courseId: row.course_id,
      course: row.course,
      teacherId: row.teacher_id,
      teacher: row.teacher,
      roomId: row.room_id,
      room: row.room,
      slotId: row.slot_id,
      time: `${row.start_time.slice(0, 5)}–${row.end_time.slice(0, 5)}`,
      weekdays: row.weekdays ?? [],
    }));
  });
}

export async function readDraftClass(actor: Actor, batchId: string) {
  const classes = await listDraftClasses(actor);
  return classes.find((item) => item.batchId === batchId) ?? null;
}

export async function deleteClass(actor: Actor, batchId: string) {
  if (actor.role !== "admin" || !actor.schoolId) refuse("You cannot change this school.");
  if (!canWrite(actor)) refuse("This school is paused. You can read, but you cannot make changes.");
  if (!batchId) refuse("Please choose a class.");
  const admin = actor as Actor & { schoolId: string };
  const versionId = await draftVersionId(admin);
  await withActorSchool(admin, async (client) => {
    const placement = await client.query(
      `select 1 from placements where school_id = $1 and version_id = $2 and batch_id = $3`,
      [admin.schoolId, versionId, batchId],
    );
    if (!placement.rowCount) refuse("You cannot change this school.");
    await client.query(`delete from sessions where school_id = $1 and version_id = $2 and batch_id = $3`, [
      admin.schoolId,
      versionId,
      batchId,
    ]);
    await client.query(`delete from placements where school_id = $1 and version_id = $2 and batch_id = $3`, [
      admin.schoolId,
      versionId,
      batchId,
    ]);
    await client.query(
      `insert into audit_log (school_id, actor_user_id, action, subject) values ($1, $2, 'save', $3)`,
      [actor.schoolId, actor.userId, `delete class ${batchId}`],
    );
  });
}

export async function addClass(actor: Actor, input: AddClassInput) {
  if (actor.role !== "admin" || !actor.schoolId) refuse("You cannot change this school.");
  if (!canWrite(actor)) refuse("This school is paused. You can read, but you cannot make changes.");
  const admin = actor as Actor & { schoolId: string };
  if (!input.courseId) refuse("Please choose a class name.", "courseId");
  if (!input.teacherId) refuse("Please choose a teacher.", "teacherId");
  if (!input.roomId) refuse("Please choose a room.", "roomId");
  if (!input.slotId) refuse("Please choose a time.", "slotId");

  const weekdays = [...new Set(input.weekdays)].filter((day) => day >= 1 && day <= 7).sort((a, b) => a - b);
  if (!weekdays.length) refuse("Please choose at least one day.", "weekdays");

  const course = await withActorSchool(admin, async (client) => {
    const result = await client.query<{ id: string; name: string; sessions_per_week: number }>(
      `select id, name, sessions_per_week from courses where id = $1 and school_id = $2 and active = true`,
      [input.courseId, admin.schoolId],
    );
    return result.rows[0] ?? null;
  });
  if (!course) refuse("Please choose a class name.", "courseId");
  if (weekdays.length !== course.sessions_per_week) {
    refuse(
      `${course.name} meets ${course.sessions_per_week} days a week. Choose ${course.sessions_per_week} days, such as ${course.sessions_per_week === 3 ? "Monday, Tuesday and Friday" : "Monday and Tuesday"}.`,
      "weekdays",
    );
  }

  const room = await withActorSchool(admin, async (client) => {
    const result = await client.query<{ id: string; name: string; seats: number }>(
      `select id, name, seats from rooms where id = $1 and school_id = $2 and active = true`,
      [input.roomId, admin.schoolId],
    );
    return result.rows[0] ?? null;
  });
  if (!room) refuse("Please choose a room.", "roomId");
  if (!input.batchId) {
    const students = Number(input.expectedStudents || "8");
    if (students > room.seats) refuse(`${room.name} has ${room.seats} seats.`, "roomId");
  }

  let batchId = input.batchId;
  const createdNew = !batchId;
  const versionId = await draftVersionId(admin);
  if (!batchId) {
    if (!input.newBatchCode.trim()) refuse("Please type a batch number.", "newBatchCode");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) refuse("Please type a start date.", "startDate");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) refuse("Please type an end date.", "endDate");
    if (input.endDate < input.startDate) refuse("The end date must be on or after the start date.", "endDate");
    const snapshot = await readSchedulingSnapshot(admin, versionId);
    const dates = sessionsBetween({
      startDate: input.startDate,
      endDate: input.endDate,
      weekdays,
      closedWeekdays: snapshot.settings.closedWeekdays,
      holidays: snapshot.holidays.map((item) => item.date),
    });
    if (!dates.length) refuse("There is no class day between those dates.", "endDate");
    try {
      const created = await saveBatch(actor, {
        code: input.newBatchCode,
        courseId: input.courseId,
        startDate: input.startDate,
        endDate: input.endDate,
        expectedStudents: input.expectedStudents || "8",
        minimumStudents: "4",
        totalSessions: String(dates.length),
      });
      batchId = created.id;
    } catch (error) {
      if (error instanceof SetupError) refuse(error.message, error.field === "code" ? "newBatchCode" : error.field);
      if (isUnique(error)) refuse("That batch code is already used.", "batchId");
      throw error;
    }
  } else {
    const identity = await readSchoolIdentity(actor);
    const today = todayInZone(identity?.time_zone ?? "Asia/Yangon");
    const batch = (await listBatches(actor)).find((item) => item.id === batchId);
    if (!batch || batch.course_id !== input.courseId) refuse("Please choose a batch for this class.", "batchId");
    if (!batchCanBeUsed(batch, today)) refuse("This batch has ended. Its name cannot be used again.", "batchId");
  }

  try {
    const saved = await savePlacement(actor, {
      versionId,
      batchId,
      teacherId: input.teacherId,
      roomId: input.roomId,
      slotId: input.slotId,
      weekdays,
    });
    const snapshot = await readSchedulingSnapshot(actor, versionId);
    const teacher = snapshot.teachers.find((item) => item.id === input.teacherId);
    const room = snapshot.rooms.find((item) => item.id === input.roomId);
    const slot = snapshot.slots.find((item) => item.id === input.slotId);
    const time = slot ? `${slot.startTime.slice(0, 5)}–${slot.endTime.slice(0, 5)}` : "that time";
    return {
      versionId,
      batchId,
      dates: saved.dates,
      sentence: `${course.name} with ${teacher?.name ?? "the teacher"} in ${room?.name ?? "the room"}, ${daysPhrase(weekdays)}, ${time}.`,
    };
  } catch (error) {
    if (createdNew) {
      await withActorSchool(admin, async (client) => {
        await client.query(`delete from sessions where batch_id = $1`, [batchId]);
        await client.query(`delete from placements where batch_id = $1`, [batchId]);
        await client.query(`delete from batches where id = $1`, [batchId]);
      });
    }
    if (error instanceof SchedulingError) refuse(error.message);
    throw error;
  }
}
