import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { canWrite, type Actor, type Role } from "./access";
import { batchHasEnded } from "./batch-code";
import { isKnownRegion } from "./holiday-drafts";
import { todayInZone } from "./holiday-dates";
import { COURSE_COLOURS } from "./course-colours";
import { pool } from "./db";
import { hashToken, newInviteToken } from "./password";
import { isoWeekday, weekdayName } from "./weekdays";
import { withSchool } from "acadehive-db";

export class SetupError extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}

function refuse(message: string, field?: string): never {
  throw new SetupError(message, field);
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

function text(value: string, field: string, label: string) {
  const trimmed = value.trim();
  if (!trimmed) refuse(`Please type ${label}.`, field);
  return trimmed;
}

function whole(value: string, field: string, label: string) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) refuse(`${label} must be more than zero.`, field);
  return number;
}

export type SlotInput = { id?: string; start: string; end: string; evening: boolean };

export async function plannedClassesForSchoolChange(
  actor: Actor,
  input: { closedWeekdays: number[]; maxDays: number; slots: SlotInput[] },
) {
  return withSchool(pool, actor.schoolId!, async (client) => {
    const sessions = await client.query<{
      date: string;
      start_time: string;
      batch: string;
      slot_id: string | null;
    }>(
      `select s.date::text, sl.start_time::text, b.code as batch, s.slot_id
       from sessions s
       join batches b on b.id = s.batch_id
       left join time_slots sl on sl.id = s.slot_id and sl.school_id = s.school_id
       where s.school_id = $1 and s.status = 'planned'
       order by s.date, sl.start_time`,
      [actor.schoolId],
    );
    const currentSlots = await client.query<{ id: string; start_time: string; end_time: string; is_evening: boolean }>(
      `select id, start_time::text, end_time::text, is_evening from time_slots where school_id = $1 and active = true`,
      [actor.schoolId],
    );
    const settings = await client.query<{ closed_weekdays: number[]; max_teaching_days_per_week: number }>(
      `select closed_weekdays, max_teaching_days_per_week from school_settings where school_id = $1`,
      [actor.schoolId],
    );
    const oldClosed = settings.rows[0]?.closed_weekdays ?? [];
    const closedChanged = JSON.stringify([...oldClosed].sort()) !== JSON.stringify([...input.closedWeekdays].sort());
    const daysChanged = settings.rows[0]?.max_teaching_days_per_week !== input.maxDays;
    const slotChanged = currentSlots.rows.some((slot) => {
      const next = input.slots.find((item) => item.id === slot.id);
      return !next || next.start !== slot.start_time.slice(0, 5) || next.end !== slot.end_time.slice(0, 5) || next.evening !== slot.is_evening;
    });

    return sessions.rows
      .filter((session) => {
        if (closedChanged && input.closedWeekdays.includes(isoWeekday(session.date))) return true;
        if (slotChanged && session.slot_id && !input.slots.some((slot) => slot.id === session.slot_id)) return true;
        if (slotChanged && session.slot_id) {
          const before = currentSlots.rows.find((slot) => slot.id === session.slot_id);
          const after = input.slots.find((slot) => slot.id === session.slot_id);
          if (before && after && (before.start_time.slice(0, 5) !== after.start || before.end_time.slice(0, 5) !== after.end || before.is_evening !== after.evening)) {
            return true;
          }
        }
        return daysChanged;
      })
      .map((session) => `${session.batch} on ${session.date} at ${session.start_time?.slice(0, 5) ?? "a class time"}`);
  }, actor.userId);
}

export async function saveSchool(
  actor: Actor,
  input: {
    name: string;
    timeZone: string;
    region: string;
    closedWeekdays: number[];
    maxDays: string;
    slots: SlotInput[];
    confirm: boolean;
  },
) {
  requireAdminWrite(actor);
  const name = text(input.name, "name", "the school name");
  const timeZone = text(input.timeZone, "timeZone", "the time zone");
  const region = text(input.region, "region", "the region");
  if (!isKnownRegion(region)) refuse("Please choose a region.", "region");
  const maxDays = whole(input.maxDays, "maxDays", "Teaching days");
  if (input.slots.length === 0) refuse("Please add at least one class time.", "slots");
  for (const slot of input.slots) {
    if (!slot.start || !slot.end) refuse("Please type a start and an end for every class time.", "slots");
    if (slot.end <= slot.start) refuse("Each class time must end after it starts.", "slots");
  }
  const ordered = [...input.slots].sort((a, b) => a.start.localeCompare(b.start));
  for (let i = 1; i < ordered.length; i += 1) {
    if (ordered[i].start < ordered[i - 1].end) refuse("Class times in one school cannot overlap.", "slots");
  }

  const affected = await plannedClassesForSchoolChange(actor, {
    closedWeekdays: input.closedWeekdays,
    maxDays,
    slots: input.slots,
  });
  if (affected.length > 0 && !input.confirm) {
    return { needsConfirm: true as const, sessions: affected };
  }

  await pool.query(`update schools set name = $1, time_zone = $2, region = $3 where id = $4`, [
    name,
    timeZone,
    region,
    actor.schoolId,
  ]);

  await withAdmin(actor, async (client) => {
    await client.query(
      `update school_settings set closed_weekdays = $1, max_teaching_days_per_week = $2 where school_id = $3`,
      [input.closedWeekdays, maxDays, actor.schoolId],
    );
    const existing = await client.query<{ id: string }>(`select id from time_slots where school_id = $1`, [actor.schoolId]);
    const keep = new Set(input.slots.map((slot) => slot.id).filter(Boolean));
    await client.query(`update time_slots set sort_order = sort_order + 1000 where school_id = $1`, [actor.schoolId]);
    for (const row of existing.rows) {
      if (!keep.has(row.id)) {
        const used = await client.query(`select 1 from sessions where school_id = $1 and slot_id = $2 limit 1`, [
          actor.schoolId,
          row.id,
        ]);
        if (used.rowCount) {
          await client.query(`update time_slots set active = false where id = $1 and school_id = $2`, [
            row.id,
            actor.schoolId,
          ]);
        } else {
          await client.query(`delete from time_slots where id = $1 and school_id = $2`, [row.id, actor.schoolId]);
        }
      }
    }
    let order = 1;
    for (const slot of ordered) {
      if (slot.id) {
        await client.query(
          `update time_slots set start_time = $1, end_time = $2, is_evening = $3, sort_order = $4, active = true where id = $5 and school_id = $6`,
          [slot.start, slot.end, slot.evening, order, slot.id, actor.schoolId],
        );
      } else {
        await client.query(
          `insert into time_slots (school_id, start_time, end_time, is_evening, sort_order) values ($1, $2, $3, $4, $5)`,
          [actor.schoolId, slot.start, slot.end, slot.evening, order],
        );
      }
      order += 1;
    }
    const leftover = await client.query<{ id: string }>(
      `select id from time_slots where school_id = $1 and active = false order by sort_order`,
      [actor.schoolId],
    );
    for (const row of leftover.rows) {
      await client.query(`update time_slots set sort_order = $1 where id = $2 and school_id = $3`, [
        order,
        row.id,
        actor.schoolId,
      ]);
      order += 1;
    }
    await audit(client, actor, "save", "school");
  });
  return { needsConfirm: false as const, sessions: [] as string[] };
}

export async function saveTeacher(
  actor: Actor,
  input: {
    id?: string;
    name: string;
    courseIds: string[];
    weeklyHourLimit: string;
    evenings: boolean;
    days: number[];
  },
) {
  const name = text(input.name, "name", "a name");
  const hours = Number(input.weeklyHourLimit);
  if (!(hours > 0)) refuse("Weekly hours must be more than zero.", "weeklyHourLimit");
  if (input.days.length === 0) refuse("Please choose at least one day.", "days");

  await withAdmin(actor, async (client) => {
    const closed = await client.query<{ closed_weekdays: number[] }>(
      `select closed_weekdays from school_settings where school_id = $1`,
      [actor.schoolId],
    );
    if (input.days.some((day) => closed.rows[0]?.closed_weekdays.includes(day))) {
      refuse("A teacher cannot be marked for a closed day.", "days");
    }
    let teacherId = input.id;
    if (teacherId) {
      const updated = await client.query(
        `update teachers set name = $1, weekly_hour_limit = $2, can_teach_evenings = $3 where id = $4 and school_id = $5`,
        [name, hours, input.evenings, teacherId, actor.schoolId],
      );
      if (updated.rowCount !== 1) refuse("You cannot change this school.");
    } else {
      teacherId = randomUUID();
      await client.query(
        `insert into teachers (id, school_id, name, weekly_hour_limit, can_teach_evenings) values ($1, $2, $3, $4, $5)`,
        [teacherId, actor.schoolId, name, hours, input.evenings],
      );
    }
    await client.query(`delete from teacher_courses where teacher_id = $1 and school_id = $2`, [
      teacherId,
      actor.schoolId,
    ]);
    await client.query(`delete from teacher_availability where teacher_id = $1 and school_id = $2`, [
      teacherId,
      actor.schoolId,
    ]);
    for (const courseId of input.courseIds) {
      await client.query(
        `insert into teacher_courses (school_id, teacher_id, course_id) values ($1, $2, $3)`,
        [actor.schoolId, teacherId, courseId],
      );
    }
    for (const day of input.days) {
      await client.query(
        `insert into teacher_availability (school_id, teacher_id, weekday) values ($1, $2, $3)`,
        [actor.schoolId, teacherId, day],
      );
    }
    await audit(client, actor, input.id ? "edit" : "add", `teacher ${name}`);
  });
}

export async function saveRoom(
  actor: Actor,
  input: { id?: string; number: string; name: string; seats: string },
) {
  const name = text(input.name, "name", "a room name");
  const number = whole(input.number, "number", "The room number");
  const seats = whole(input.seats, "seats", "Seats");
  await withAdmin(actor, async (client) => {
    if (input.id) {
      const updated = await client.query(
        `update rooms set number = $1, name = $2, seats = $3 where id = $4 and school_id = $5`,
        [number, name, seats, input.id, actor.schoolId],
      );
      if (updated.rowCount !== 1) refuse("You cannot change this school.");
    } else {
      await client.query(`insert into rooms (school_id, number, name, seats) values ($1, $2, $3, $4)`, [
        actor.schoolId,
        number,
        name,
        seats,
      ]);
    }
    await audit(client, actor, input.id ? "edit" : "add", `room ${name}`);
  });
}

export async function saveCourse(
  actor: Actor,
  input: {
    id?: string;
    name: string;
    weeks: string;
    sessionsPerWeek: string;
    colour: string;
    allowedWeekdays?: number[];
    allowedSlotIds?: string[];
    timeOptionsPerMonth?: string;
    preferredTeacherIds?: string[];
    exceptionEndDate?: string;
    exceptionWeekdays?: number[];
    exceptionSlotIds?: string[];
  },
) {
  const name = text(input.name, "name", "a course title");
  const weeks = whole(input.weeks, "weeks", "Weeks");
  const sessions = whole(input.sessionsPerWeek, "sessionsPerWeek", "Sessions a week");
  const colour = COURSE_COLOURS.find((item) => item.id === input.colour);
  if (!colour) refuse("Please choose a colour.", "colour");
  const timeOptions = input.timeOptionsPerMonth ? whole(input.timeOptionsPerMonth, "timeOptionsPerMonth", "Time options a month") : 2;
  const allowedWeekdays = (input.allowedWeekdays ?? []).filter((day) => day >= 1 && day <= 7);
  await withAdmin(actor, async (client) => {
    let courseId = input.id;
    if (input.id) {
      const updated = await client.query(
        `update courses set name = $1, weeks = $2, sessions_per_week = $3, background_colour = $4, text_colour = $5,
                allowed_weekdays = $6, time_options_per_month = $7
         where id = $8 and school_id = $9`,
        [name, weeks, sessions, colour.background, colour.text, allowedWeekdays, timeOptions, input.id, actor.schoolId],
      );
      if (updated.rowCount !== 1) refuse("You cannot change this school.");
    } else {
      const inserted = await client.query<{ id: string }>(
        `insert into courses (school_id, name, weeks, sessions_per_week, background_colour, text_colour, allowed_weekdays, time_options_per_month)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [actor.schoolId, name, weeks, sessions, colour.background, colour.text, allowedWeekdays, timeOptions],
      );
      courseId = inserted.rows[0].id;
    }
    await client.query(`delete from course_allowed_slots where course_id = $1 and school_id = $2`, [
      courseId,
      actor.schoolId,
    ]);
    await client.query(`delete from course_exceptions where course_id = $1 and school_id = $2`, [courseId, actor.schoolId]);
    await client.query(`delete from course_preferred_teachers where course_id = $1 and school_id = $2`, [
      courseId,
      actor.schoolId,
    ]);
    for (const slotId of input.allowedSlotIds ?? []) {
      const slot = await client.query(`select 1 from time_slots where id = $1 and school_id = $2`, [
        slotId,
        actor.schoolId,
      ]);
      if (!slot.rowCount) refuse("You cannot change this school.");
      await client.query(`insert into course_allowed_slots (school_id, course_id, slot_id) values ($1, $2, $3)`, [
        actor.schoolId,
        courseId,
        slotId,
      ]);
    }
    if (input.exceptionEndDate) {
      await client.query(
        `insert into course_exceptions (school_id, course_id, end_date, weekdays, slot_ids)
         values ($1, $2, $3, $4, $5)`,
        [
          actor.schoolId,
          courseId,
          input.exceptionEndDate,
          input.exceptionWeekdays ?? [],
          input.exceptionSlotIds ?? [],
        ],
      );
    }
    for (const teacherId of input.preferredTeacherIds ?? []) {
      const teacher = await client.query(`select 1 from teachers where id = $1 and school_id = $2`, [
        teacherId,
        actor.schoolId,
      ]);
      if (!teacher.rowCount) refuse("You cannot change this school.");
      await client.query(
        `insert into course_preferred_teachers (school_id, course_id, teacher_id) values ($1, $2, $3)`,
        [actor.schoolId, courseId, teacherId],
      );
    }
    await audit(client, actor, input.id ? "edit" : "add", `course ${name}`);
  });
}

export async function saveBatch(
  actor: Actor,
  input: {
    id?: string;
    code: string;
    courseId: string;
    startDate: string;
    endDate: string;
    expectedStudents: string;
    minimumStudents: string;
    totalSessions: string;
  },
) {
  if (!input.courseId) refuse("Please choose a course.", "courseId");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) refuse("Please type a start date.", "startDate");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) refuse("Please type an end date.", "endDate");
  if (input.endDate < input.startDate) refuse("The end date must be on or after the start date.", "endDate");
  const expected = whole(input.expectedStudents, "expectedStudents", "Expected students");
  const minimum = whole(input.minimumStudents, "minimumStudents", "Minimum students");
  return withAdmin(actor, async (client) => {
    const course = await client.query<{ name: string; weeks: number; sessions_per_week: number }>(
      `select name, weeks, sessions_per_week from courses where id = $1 and school_id = $2`,
      [input.courseId, actor.schoolId],
    );
    if (!course.rows[0]) refuse("Please choose a course.", "courseId");
    const fallback = course.rows[0].weeks * course.rows[0].sessions_per_week;
    const total = input.totalSessions ? whole(input.totalSessions, "totalSessions", "Total sessions") : fallback;
    const school = await client.query<{ time_zone: string }>(`select time_zone from schools where id = $1`, [actor.schoolId]);
    const today = todayInZone(school.rows[0]?.time_zone ?? "Asia/Yangon");
    const code = text(input.code, "code", "a batch number");
    if (input.id) {
      const current = await client.query<{ code: string; end_date: string }>(
        `select code, end_date::text from batches where id = $1 and school_id = $2`,
        [input.id, actor.schoolId],
      );
      if (!current.rows[0]) refuse("You cannot change this school.");
      if (batchHasEnded(current.rows[0].end_date, today) && code !== current.rows[0].code) {
        refuse("This batch has ended. Its name cannot be used again.", "code");
      }
      await refuseTakenBatchName(client, actor.schoolId!, code, today, input.id);
      const updated = await client.query(
        `update batches set code = $1, course_id = $2, start_date = $3, end_date = $4, expected_students = $5, minimum_students = $6, total_sessions = $7
         where id = $8 and school_id = $9`,
        [code, input.courseId, input.startDate, input.endDate, expected, minimum, total, input.id, actor.schoolId],
      );
      if (updated.rowCount !== 1) refuse("You cannot change this school.");
      await audit(client, actor, "edit", `batch ${code}`);
      return { id: input.id, code };
    }
    await refuseTakenBatchName(client, actor.schoolId!, code, today);
    try {
      const inserted = await client.query<{ id: string }>(
        `insert into batches (school_id, code, course_id, start_date, end_date, total_sessions, expected_students, minimum_students)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [actor.schoolId, code, input.courseId, input.startDate, input.endDate, total, expected, minimum],
      );
      await audit(client, actor, "add", `batch ${code}`);
      return { id: inserted.rows[0].id, code };
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "23505") {
        refuse("That batch name is already used.", "code");
      }
      throw error;
    }
  });
}

async function refuseTakenBatchName(client: PoolClient, schoolId: string, code: string, today: string, exceptId?: string) {
  const taken = await client.query<{ id: string; end_date: string }>(
    `select id, end_date::text from batches where school_id = $1 and lower(code) = lower($2)`,
    [schoolId, code],
  );
  const row = taken.rows.find((item) => item.id !== exceptId);
  if (!row) return;
  if (batchHasEnded(row.end_date, today)) refuse("That batch name has ended and cannot be used again.", "code");
  refuse("That batch name is already used.", "code");
}

async function inUse(client: PoolClient, schoolId: string, kind: string, id: string) {
  if (kind === "teacher") {
    const result = await client.query(`select 1 from sessions where school_id = $1 and teacher_id = $2 limit 1`, [
      schoolId,
      id,
    ]);
    return (result.rowCount ?? 0) > 0;
  }
  if (kind === "room") {
    const result = await client.query(`select 1 from sessions where school_id = $1 and room_id = $2 limit 1`, [
      schoolId,
      id,
    ]);
    return (result.rowCount ?? 0) > 0;
  }
  if (kind === "course") {
    const result = await client.query(`select 1 from batches where school_id = $1 and course_id = $2 limit 1`, [
      schoolId,
      id,
    ]);
    return (result.rowCount ?? 0) > 0;
  }
  if (kind === "batch") {
    const result = await client.query(`select 1 from sessions where school_id = $1 and batch_id = $2 limit 1`, [
      schoolId,
      id,
    ]);
    return (result.rowCount ?? 0) > 0;
  }
  if (kind === "account") {
    return true;
  }
  return false;
}

export async function setTeacherPaused(actor: Actor, id: string, paused: boolean) {
  await withAdmin(actor, async (client) => {
    const updated = await client.query(
      `update teachers set paused = $1 where id = $2 and school_id = $3 and active = true`,
      [paused, id, actor.schoolId],
    );
    if (updated.rowCount !== 1) refuse("You cannot change this school.");
    await audit(client, actor, paused ? "pause" : "resume", `teacher ${id}`);
  });
}

export async function makeInactive(actor: Actor, kind: string, id: string, confirm: boolean) {
  return withAdmin(actor, async (client) => {
    const used = await inUse(client, actor.schoolId!, kind, id);
    if (!confirm) {
      return { needsConfirm: true as const, used };
    }
    let updated;
    if (kind === "teacher") {
      updated = await client.query(`update teachers set active = false where id = $1 and school_id = $2`, [
        id,
        actor.schoolId,
      ]);
    } else if (kind === "room") {
      updated = await client.query(`update rooms set active = false where id = $1 and school_id = $2`, [
        id,
        actor.schoolId,
      ]);
    } else if (kind === "course") {
      updated = await client.query(`update courses set active = false where id = $1 and school_id = $2`, [
        id,
        actor.schoolId,
      ]);
    } else if (kind === "batch") {
      updated = await client.query(
        `update batches set active = false, status = 'cancelled' where id = $1 and school_id = $2`,
        [id, actor.schoolId],
      );
    } else if (kind === "account") {
      updated = await client.query(`update memberships set active = false where id = $1 and school_id = $2`, [
        id,
        actor.schoolId,
      ]);
    } else refuse("You cannot change this school.");
    if (updated.rowCount !== 1) refuse("You cannot change this school.");
    await audit(client, actor, "inactive", `${kind} ${id}`);
    return { needsConfirm: false as const, used };
  });
}

export async function createAccount(
  actor: Actor,
  input: { name: string; email: string; role: string; teacherId: string; batchId: string },
) {
  requireAdminWrite(actor);
  const name = text(input.name, "name", "a name");
  const email = text(input.email, "email", "an email").toLowerCase();
  if (input.role !== "admin" && input.role !== "teacher" && input.role !== "student") {
    refuse("Please choose a role.", "role");
  }
  const role = input.role as Role;
  if (role === "teacher" && !input.teacherId) refuse("Please choose a teacher.", "teacherId");
  if (role === "student" && !input.batchId) refuse("Please choose a batch.", "batchId");

  const existing = await pool.query(`select id from users where email = $1`, [email]);
  if (existing.rowCount) refuse("That email already has a login.", "email");

  const userId = randomUUID();
  const token = newInviteToken();
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await pool.query(`insert into users (id, name, email) values ($1, $2, $3)`, [userId, name, email]);

  await withAdmin(actor, async (client) => {
    await client.query(`insert into memberships (school_id, user_id, role) values ($1, $2, $3)`, [
      actor.schoolId,
      userId,
      role,
    ]);
    if (role === "teacher") {
      const teacher = await client.query<{ user_id: string | null }>(
        `select user_id from teachers where id = $1 and school_id = $2`,
        [input.teacherId, actor.schoolId],
      );
      if (!teacher.rows[0]) refuse("Please choose a teacher.", "teacherId");
      if (teacher.rows[0].user_id) refuse("That teacher already has a login.", "teacherId");
      const linked = await client.query(`update teachers set user_id = $1 where id = $2 and school_id = $3`, [
        userId,
        input.teacherId,
        actor.schoolId,
      ]);
      if (linked.rowCount !== 1) refuse("Please choose a teacher.", "teacherId");
    }
    if (role === "student") {
      const batch = await client.query(`select 1 from batches where id = $1 and school_id = $2`, [
        input.batchId,
        actor.schoolId,
      ]);
      if (!batch.rowCount) refuse("Please choose a batch.", "batchId");
      await client.query(
        `insert into enrollments (school_id, batch_id, student_user_id) values ($1, $2, $3)`,
        [actor.schoolId, input.batchId, userId],
      );
    }
    await client.query(
      `insert into invites (school_id, user_id, token_hash, expires_at) values ($1, $2, $3, $4)`,
      [actor.schoolId, userId, hashToken(token), expires],
    );
    await audit(client, actor, "add", `account ${email}`);
  });

  return `${process.env.BETTER_AUTH_URL}/set-password?token=${token}`;
}

export async function markHolidaysChecked(actor: Actor) {
  await withAdmin(actor, async (client) => {
    await client.query(`update school_settings set holidays_checked = true where school_id = $1`, [actor.schoolId]);
    await audit(client, actor, "save", "holidays");
  });
}

export { weekdayName };
