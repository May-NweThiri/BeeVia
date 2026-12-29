import "server-only";
import { canWrite, type Actor } from "./access";
import { withActorSchool } from "./access";
import { pool } from "./db";
import { todayInZone } from "./holiday-dates";
import { isoWeekday } from "./weekdays";

export class AvailabilityError extends Error {}

function refuse(message: string): never {
  throw new AvailabilityError(message);
}

export async function saveAvailability(actor: Actor, weekdays: number[]) {
  if (actor.role !== "teacher" || !actor.schoolId) refuse("You cannot change this school.");
  if (!canWrite(actor)) refuse("This school is paused. You can read, but you cannot make changes.");
  const schoolId = actor.schoolId;
  const school = await pool.query<{ time_zone: string }>(`select time_zone from schools where id = $1`, [schoolId]);
  const today = todayInZone(school.rows[0]?.time_zone ?? "Asia/Yangon");
  const wanted = [...new Set(weekdays)].filter((day) => day >= 1 && day <= 7).sort((a, b) => a - b);

  return withActorSchool({ schoolId, userId: actor.userId }, async (client) => {
    const teacher = await client.query<{ id: string }>(
      `select id from teachers where user_id = $1 and school_id = $2 and active = true`,
      [actor.userId, schoolId],
    );
    if (!teacher.rows[0]) refuse("Your teacher record is not ready yet.");
    const teacherId = teacher.rows[0].id;
    const settings = await client.query<{ closed_weekdays: number[]; max_teaching_days_per_week: number }>(
      `select closed_weekdays, max_teaching_days_per_week from school_settings where school_id = $1`,
      [schoolId],
    );
    const closed = new Set(settings.rows[0]?.closed_weekdays ?? []);
    const maxDays = settings.rows[0]?.max_teaching_days_per_week ?? 1;
    if (wanted.some((day) => closed.has(day))) refuse("The school is closed on one of those days.");
    if (wanted.length > maxDays) refuse(`You can teach at most ${maxDays} days a week.`);
    if (wanted.length === 0) refuse("Please choose at least one day.");

    const currentRows = await client.query<{ weekday: number }>(
      `select weekday from teacher_availability where teacher_id = $1 and school_id = $2`,
      [teacherId, schoolId],
    );
    const current = currentRows.rows.map((row) => row.weekday);
    const version = await client.query<{ id: string }>(
      `select id from timetable_versions where school_id = $1 and status = 'published'`,
      [schoolId],
    );
    const sessions = version.rows[0]
      ? await client.query<{ date: string }>(
          `select date::text from sessions
           where school_id = $4 and version_id = $1 and teacher_id = $2 and status = 'planned' and date >= $3`,
          [version.rows[0].id, teacherId, today, schoolId],
        )
      : { rows: [] };
    const busyDays = new Set(sessions.rows.map((row) => isoWeekday(row.date)));
    const removed = current.filter((day) => !wanted.includes(day));
    const blocked = removed.filter((day) => busyDays.has(day));
    const saved = [...wanted, ...blocked].filter((day, index, all) => all.indexOf(day) === index).sort((a, b) => a - b);

    await client.query(`delete from teacher_availability where teacher_id = $1 and school_id = $2`, [teacherId, schoolId]);
    for (const day of saved) {
      await client.query(
        `insert into teacher_availability (school_id, teacher_id, weekday) values ($1, $2, $3)`,
        [schoolId, teacherId, day],
      );
    }

    if (blocked.length) {
      await client.query(
        `insert into availability_requests (school_id, teacher_id, requested_weekdays)
         values ($1, $2, $3)
         on conflict (school_id, teacher_id)
         do update set requested_weekdays = excluded.requested_weekdays, created_at = now()`,
        [schoolId, teacherId, wanted],
      );
      return { saved: true, request: true };
    }

    await client.query(`delete from availability_requests where teacher_id = $1 and school_id = $2`, [
      teacherId,
      schoolId,
    ]);
    return { saved: true, request: false };
  });
}
