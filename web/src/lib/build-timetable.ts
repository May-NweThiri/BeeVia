import "server-only";
import { randomUUID } from "node:crypto";
import { canWrite, withActorSchool, type Actor } from "./access";
import { addDays, todayInZone } from "./holiday-dates";
import { batchCanBeUsed, listBatches, listCourses, readSchoolIdentity } from "./setup-read";
import { saveBatch, SetupError } from "./setup-save";
import { sessionsBetween } from "@/scheduling/dates";
import { findFree } from "@/scheduling/find-free";
import {
  copyPublishedToDraft,
  readSchedulingSnapshot,
  savePlacement,
  SchedulingError,
} from "@/scheduling/db";

export class BuildError extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}

function refuse(message: string, field?: string): never {
  throw new BuildError(message, field);
}

function adminOf(actor: Actor) {
  if (actor.role !== "admin" || !actor.schoolId) refuse("You cannot change this school.");
  if (!canWrite(actor)) refuse("This school is paused. You can read, but you cannot make changes.");
  return actor as Actor & { schoolId: string };
}

async function schoolToday(actor: Actor) {
  const identity = await readSchoolIdentity(actor);
  return todayInZone(identity?.time_zone ?? "Asia/Yangon");
}

async function versionFor(actor: Actor & { schoolId: string }, version: "draft" | "published") {
  return withActorSchool(actor, async (client) => {
    const result = await client.query<{ id: string; status: string }>(
      `select id, status from timetable_versions where school_id = $1 and status in ('draft', 'published')`,
      [actor.schoolId],
    );
    const draft = result.rows.find((row) => row.status === "draft")?.id ?? null;
    const published = result.rows.find((row) => row.status === "published")?.id ?? null;
    if (version === "published" && published) return { id: published, status: "published" as const };
    if (draft) return { id: draft, status: "draft" as const };
    if (published) return { id: published, status: "published" as const };
    return null;
  });
}

async function draftForBuild(actor: Actor & { schoolId: string }) {
  const current = await versionFor(actor, "draft");
  if (current?.status === "draft") return current.id;
  if (current?.status === "published") {
    try {
      const draft = await copyPublishedToDraft(actor);
      return draft.versionId;
    } catch (error) {
      if (!(error instanceof SchedulingError) || error.message !== "A draft timetable already exists.") throw error;
      const again = await versionFor(actor, "draft");
      if (again?.status === "draft") return again.id;
      throw error;
    }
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

export async function readBuildChoices(
  actor: Actor,
  input: {
    courseId: string;
    batchId: string;
    startDate: string;
    endDate: string;
    weekdays: number[];
    slotId: string;
    version: "draft" | "published";
  },
) {
  if (actor.role !== "admin" || !actor.schoolId) refuse("You cannot change this school.");
  const admin = actor as Actor & { schoolId: string };
  if (!input.courseId || !input.batchId || !input.startDate || !input.endDate || !input.slotId || !input.weekdays.length) {
    return { rooms: [], teachers: [], dates: [] as string[] };
  }
  if (input.endDate < input.startDate) refuse("The end date must be on or after the start date.", "endDate");

  const current = await versionFor(admin, input.version);
  if (!current) return { rooms: [], teachers: [], dates: [] as string[] };
  const snapshot = await readSchedulingSnapshot(admin, current.id);
  const slot = snapshot.slots.find((item) => item.id === input.slotId);
  if (!slot) return { rooms: [], teachers: [], dates: [] as string[] };
  const dates = sessionsBetween({
    startDate: input.startDate,
    endDate: input.endDate,
    weekdays: input.weekdays,
    closedWeekdays: snapshot.settings.closedWeekdays,
    holidays: snapshot.holidays.map((item) => item.date),
  });
  const batch = snapshot.batches.find((item) => item.id === input.batchId);
  const found = findFree({
    dates,
    slot,
    teachers: snapshot.teachers,
    rooms: snapshot.rooms,
    sessions: snapshot.sessions.filter((session) => session.batchId !== input.batchId),
    settings: snapshot.settings,
    holidays: snapshot.holidays,
    courseId: input.courseId,
    students: batch?.expectedStudents,
  });
  const teachers = found.freeTeachers.filter((teacher) => {
    const row = snapshot.teachers.find((item) => item.id === teacher.id);
    return row?.courseIds.includes(input.courseId);
  });
  const rooms = found.freeRooms;
  return {
    dates,
    rooms: rooms.map((room) => ({ id: room.id, name: room.name })),
    teachers: teachers.map((teacher) => ({ id: teacher.id, name: teacher.name })),
  };
}

function isUnique(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "23505");
}

export async function createBuildBatch(
  actor: Actor,
  input: { courseId: string; code?: string; expectedStudents: string; startDate?: string },
) {
  const admin = adminOf(actor);
  if (!input.courseId) refuse("Please choose a course.", "courseId");
  if (!input.code?.trim()) refuse("Please type a batch number.", "newBatchCode");
  const course = (await listCourses(admin)).find((item) => item.id === input.courseId && item.active);
  if (!course) refuse("Please choose a course.", "courseId");
  const startDate =
    input.startDate && /^\d{4}-\d{2}-\d{2}$/.test(input.startDate) ? input.startDate : await schoolToday(admin);
  try {
    const saved = await saveBatch(admin, {
      code: input.code.trim(),
      courseId: input.courseId,
      startDate,
      endDate: addDays(startDate, Math.max(course.weeks, 1) * 7 - 1),
      expectedStudents: input.expectedStudents || "8",
      minimumStudents: "4",
      totalSessions: "",
    });
    return { id: saved.id, code: saved.code, course_id: input.courseId, start_date: startDate };
  } catch (error) {
    if (error instanceof SetupError) refuse(error.message, error.field === "code" ? "newBatchCode" : error.field);
    if (isUnique(error)) refuse("That batch code is already used.", "newBatchCode");
    throw error;
  }
}

export async function duplicateBatch(actor: Actor, batchId: string) {
  const admin = adminOf(actor);
  const today = await schoolToday(admin);
  const batch = (await listBatches(admin)).find((item) => item.id === batchId && item.active);
  if (!batch) refuse("Please choose a batch for this course.", "batchId");
  if (!batchCanBeUsed(batch, today)) refuse("This batch has ended. Its name cannot be used again.", "batchId");
  if (batch.start_date < today) refuse("This batch already started. You cannot duplicate it.", "batchId");

  const codes = new Set((await listBatches(admin)).map((item) => item.code));
  let code = `${batch.code} copy`;
  let n = 2;
  while (codes.has(code)) {
    code = `${batch.code} copy ${n}`;
    n += 1;
  }

  const id = randomUUID();
  await withActorSchool(admin, async (client) => {
    await client.query(
      `insert into batches (id, school_id, code, course_id, start_date, end_date, total_sessions, expected_students, minimum_students)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, admin.schoolId, code, batch.course_id, batch.start_date, batch.end_date, batch.total_sessions, batch.expected_students, batch.minimum_students],
    );
    await client.query(
      `insert into audit_log (school_id, actor_user_id, action, subject) values ($1, $2, 'add', $3)`,
      [admin.schoolId, admin.userId, `batch ${code}`],
    );
  });
  return { id, code };
}

export async function saveBuildClass(
  actor: Actor,
  input: {
    courseId: string;
    batchId: string;
    startDate: string;
    endDate: string;
    weekdays: number[];
    slotId: string;
    roomId: string;
    teacherId: string;
    version: "draft" | "published";
  },
) {
  const admin = adminOf(actor);
  if (!input.courseId) refuse("Please choose a course.", "courseId");
  if (!input.batchId) refuse("Please choose a batch for this course.", "batchId");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) refuse("Please type a start date.", "startDate");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) refuse("Please type an end date.", "endDate");
  if (input.endDate < input.startDate) refuse("The end date must be on or after the start date.", "endDate");
  if (!input.slotId) refuse("Please choose a time.", "slotId");
  if (!input.roomId) refuse("Please choose a room.", "roomId");
  if (!input.teacherId) refuse("Please choose a teacher.", "teacherId");

  const course = (await listCourses(admin)).find((item) => item.id === input.courseId && item.active);
  if (!course) refuse("Please choose a course.", "courseId");
  const weekdays = [...new Set(input.weekdays)].filter((day) => day >= 1 && day <= 7).sort((a, b) => a - b);
  if (weekdays.length !== course.sessions_per_week) {
    refuse(`Please choose ${course.sessions_per_week} days.`, "weekdays");
  }
  const batch = (await listBatches(admin)).find((item) => item.id === input.batchId && item.active);
  if (!batch || batch.course_id !== input.courseId) refuse("Please choose a batch for this course.", "batchId");
  if (!batchCanBeUsed(batch, await schoolToday(admin))) refuse("This batch has ended. Its name cannot be used again.", "batchId");

  const versionId = input.version === "published" ? (await versionFor(admin, "published"))?.id : await draftForBuild(admin);
  if (!versionId) refuse("There is no timetable to change.");
  const snapshot = await readSchedulingSnapshot(admin, versionId);
  const dates = sessionsBetween({
    startDate: input.startDate,
    endDate: input.endDate,
    weekdays,
    closedWeekdays: snapshot.settings.closedWeekdays,
    holidays: snapshot.holidays.map((item) => item.date),
  });
  if (!dates.length) refuse("There is no class day between those dates.", "endDate");

  const choices = await readBuildChoices(admin, { ...input, weekdays, version: input.version === "published" ? "published" : "draft" });
  if (!choices.rooms.some((room) => room.id === input.roomId)) refuse("Please choose an available room.", "roomId");
  if (!choices.teachers.some((teacher) => teacher.id === input.teacherId)) {
    refuse("Please choose an available teacher.", "teacherId");
  }

  await withActorSchool(admin, async (client) => {
    await client.query(
      `update batches set start_date = $1, end_date = $2, total_sessions = $3 where id = $4 and school_id = $5`,
      [input.startDate, input.endDate, dates.length, input.batchId, admin.schoolId],
    );
  });

  try {
    await savePlacement(admin, {
      versionId,
      batchId: input.batchId,
      teacherId: input.teacherId,
      roomId: input.roomId,
      slotId: input.slotId,
      weekdays,
    });
  } catch (error) {
    if (error instanceof SchedulingError) refuse(error.message);
    throw error;
  }

  return { versionId, dates };
}

export async function readBuildClass(actor: Actor, batchId: string, version: "draft" | "published") {
  if (actor.role !== "admin" || !actor.schoolId) return null;
  const admin = actor as Actor & { schoolId: string };
  const current = await versionFor(admin, version);
  if (!current) return null;
  return withActorSchool(admin, async (client) => {
    const result = await client.query<{
      batch_id: string;
      course_id: string;
      teacher_id: string | null;
      room_id: string | null;
      slot_id: string | null;
      weekdays: number[] | null;
      start_date: string;
      last_date: string | null;
    }>(
      `select b.id as batch_id, b.course_id, p.teacher_id, p.room_id, p.slot_id, p.weekdays, b.start_date::text,
              (select max(s.date)::text from sessions s where s.school_id = $3 and s.version_id = $1 and s.batch_id = b.id and s.status = 'planned') as last_date
       from batches b
       left join placements p on p.batch_id = b.id and p.version_id = $1 and p.school_id = $3
       where b.id = $2 and b.school_id = $3 and b.active = true`,
      [current.id, batchId, admin.schoolId],
    );
    return result.rows[0] ?? null;
  });
}
