import "server-only";
import type { Actor } from "./access";
import { withActorSchool } from "./access";
import { batchHasEnded } from "./batch-code";

export type GuideStep = {
  id: string;
  title: string;
  href: string;
  done: boolean;
};

export async function readGuide(actor: Actor): Promise<GuideStep[]> {
  return withActorSchool(actor as Actor & { schoolId: string }, async (client) => {
    const slots = await client.query(`select 1 from time_slots where school_id = $1 and active = true limit 1`, [
      actor.schoolId,
    ]);
    const rooms = await client.query(`select 1 from rooms where school_id = $1 and active = true limit 1`, [actor.schoolId]);
    const courses = await client.query(`select 1 from courses where school_id = $1 and active = true limit 1`, [
      actor.schoolId,
    ]);
    const teachers = await client.query(`select 1 from teachers where school_id = $1 and active = true limit 1`, [
      actor.schoolId,
    ]);
    const holidays = await client.query<{ holidays_checked: boolean }>(
      `select holidays_checked from school_settings where school_id = $1`,
      [actor.schoolId],
    );
    const batches = await client.query(`select 1 from batches where school_id = $1 and active = true limit 1`, [
      actor.schoolId,
    ]);
    return [
      { id: "school", title: "School details", href: "/setup/school", done: (slots.rowCount ?? 0) > 0 },
      { id: "rooms", title: "Rooms", href: "/setup/rooms", done: (rooms.rowCount ?? 0) > 0 },
      { id: "courses", title: "Courses", href: "/setup/courses", done: (courses.rowCount ?? 0) > 0 },
      { id: "teachers", title: "Teachers", href: "/setup/teachers", done: (teachers.rowCount ?? 0) > 0 },
      { id: "holidays", title: "Holidays", href: "/holidays", done: Boolean(holidays.rows[0]?.holidays_checked) },
      { id: "batches", title: "Batches", href: "/setup/batches", done: (batches.rowCount ?? 0) > 0 },
    ];
  });
}

export function clockTime(value: string) {
  return value.slice(0, 5);
}

export async function readSchoolSetup(actor: Actor) {
  const identity = await readSchoolIdentity(actor);
  const school = await withActorSchool(actor as Actor & { schoolId: string }, async (client) => {
    const settings = await client.query<{ closed_weekdays: number[]; max_teaching_days_per_week: number }>(
      `select closed_weekdays, max_teaching_days_per_week from school_settings where school_id = $1`,
      [actor.schoolId],
    );
    const slots = await client.query<{
      id: string;
      start_time: string;
      end_time: string;
      is_evening: boolean;
    }>(
      `select id, start_time::text, end_time::text, is_evening from time_slots where school_id = $1 and active = true order by sort_order`,
      [actor.schoolId],
    );
    return { settings: settings.rows[0], slots: slots.rows };
  });
  return {
    name: identity?.name ?? actor.schoolName ?? "",
    timeZone: identity?.time_zone ?? "",
    region: identity?.region ?? "",
    ...school,
  };
}

export async function schoolNeedsGuide(actor: Actor) {
  if (actor.role !== "admin" || !actor.schoolId) return false;
  const steps = await readGuide(actor);
  return steps.some((step) => !step.done);
}

export async function readSchoolIdentity(actor: Actor) {
  const { pool } = await import("./db");
  const result = await pool.query<{ name: string; time_zone: string; region: string }>(
    `select name, time_zone, region from schools where id = $1`,
    [actor.schoolId],
  );
  return result.rows[0];
}

export function teacherCanBeAssigned(teacher: { active: boolean; paused: boolean }) {
  return teacher.active && !teacher.paused;
}

export function batchCanBeUsed(batch: { active: boolean; end_date: string }, today: string) {
  return batch.active && !batchHasEnded(batch.end_date, today);
}

export async function listTeachers(actor: Actor) {
  return withActorSchool(actor as Actor & { schoolId: string }, async (client) => {
    const teachers = await client.query<{
      id: string;
      name: string;
      weekly_hour_limit: string;
      can_teach_evenings: boolean;
      paused: boolean;
      active: boolean;
      user_id: string | null;
    }>(
      `select id, name, weekly_hour_limit::text, can_teach_evenings, paused, active, user_id
       from teachers where school_id = $1 order by name`,
      [actor.schoolId],
    );
    const courses = await client.query<{ teacher_id: string; course_id: string }>(
      `select teacher_id, course_id from teacher_courses where school_id = $1`,
      [actor.schoolId],
    );
    const days = await client.query<{ teacher_id: string; weekday: number }>(
      `select teacher_id, weekday from teacher_availability where school_id = $1`,
      [actor.schoolId],
    );
    return teachers.rows.map((teacher) => ({
      ...teacher,
      courseIds: courses.rows.filter((row) => row.teacher_id === teacher.id).map((row) => row.course_id),
      days: days.rows.filter((row) => row.teacher_id === teacher.id).map((row) => row.weekday),
    }));
  });
}

export async function listRooms(actor: Actor) {
  return withActorSchool(actor as Actor & { schoolId: string }, async (client) => {
    const result = await client.query<{ id: string; number: number; name: string; seats: number; active: boolean }>(
      `select id, number, name, seats, active from rooms where school_id = $1 order by number`,
      [actor.schoolId],
    );
    return result.rows;
  });
}

export async function listCourses(actor: Actor) {
  return withActorSchool(actor as Actor & { schoolId: string }, async (client) => {
    const result = await client.query<{
      id: string;
      name: string;
      weeks: number;
      sessions_per_week: number;
      background_colour: string;
      text_colour: string;
      active: boolean;
    }>(
      `select id, name, weeks, sessions_per_week, background_colour, text_colour, active
       from courses where school_id = $1 order by name`,
      [actor.schoolId],
    );
    return result.rows;
  });
}

export async function readCourse(actor: Actor, id: string) {
  return withActorSchool(actor as Actor & { schoolId: string }, async (client) => {
    const course = await client.query<{
      id: string;
      name: string;
      weeks: number;
      sessions_per_week: number;
      background_colour: string;
      text_colour: string;
      allowed_weekdays: number[];
      time_options_per_month: number;
      active: boolean;
    }>(
      `select id, name, weeks, sessions_per_week, background_colour, text_colour, allowed_weekdays, time_options_per_month, active
       from courses where id = $1 and school_id = $2`,
      [id, actor.schoolId],
    );
    if (!course.rowCount) return null;
    const slots = await client.query<{ slot_id: string }>(
      `select slot_id from course_allowed_slots where course_id = $1 and school_id = $2`,
      [id, actor.schoolId],
    );
    const preferred = await client.query<{ teacher_id: string }>(
      `select teacher_id from course_preferred_teachers where course_id = $1 and school_id = $2`,
      [id, actor.schoolId],
    );
    const exceptions = await client.query<{ end_date: string; weekdays: number[]; slot_ids: string[] }>(
      `select end_date::text, weekdays, slot_ids from course_exceptions where course_id = $1 and school_id = $2 order by end_date`,
      [id, actor.schoolId],
    );
    return {
      ...course.rows[0],
      allowedSlotIds: slots.rows.map((row) => row.slot_id),
      preferredTeacherIds: preferred.rows.map((row) => row.teacher_id),
      exception: exceptions.rows[0] ?? null,
    };
  });
}

export async function listBatches(actor: Actor) {
  return withActorSchool(actor as Actor & { schoolId: string }, async (client) => {
    const result = await client.query<{
      id: string;
      code: string;
      course_id: string;
      course: string;
      start_date: string;
      end_date: string;
      total_sessions: number;
      expected_students: number;
      minimum_students: number;
      active: boolean;
    }>(
      `select b.id, b.code, b.course_id, c.name as course, b.start_date::text, b.end_date::text, b.total_sessions,
              b.expected_students, b.minimum_students, b.active
       from batches b join courses c on c.id = b.course_id
       where b.school_id = $1
       order by b.code`,
      [actor.schoolId],
    );
    return result.rows;
  });
}

export async function listAccounts(actor: Actor) {
  return withActorSchool(actor as Actor & { schoolId: string }, async (client) => {
    const result = await client.query<{
      id: string;
      user_id: string;
      role: string;
      active: boolean;
      name: string;
      email: string;
    }>(
      `select m.id, m.user_id, m.role, m.active, u.name, u.email
       from memberships m join users u on u.id = m.user_id
       where m.school_id = $1
       order by u.name`,
      [actor.schoolId],
    );
    return result.rows;
  });
}

export async function readClosedWeekdays(actor: Actor) {
  return withActorSchool(actor as Actor & { schoolId: string }, async (client) => {
    const result = await client.query<{ closed_weekdays: number[] }>(
      `select closed_weekdays from school_settings where school_id = $1`,
      [actor.schoolId],
    );
    return result.rows[0]?.closed_weekdays ?? [];
  });
}
