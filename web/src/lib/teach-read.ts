import "server-only";
import type { Actor } from "./access";
import { withActorSchool } from "./access";
import { pool } from "./db";
import { todayInZone } from "./holiday-dates";
import { helloLine, phoneDate } from "./phone";
import { clockTime } from "./setup-read";
import { weekDates } from "./timetable";
import { WEEKDAYS, weekdayName } from "./weekdays";
import { weekStart } from "@/scheduling/dates";

export type TeachClass = {
  id: string;
  date: string;
  start: string;
  course: string;
  room: string;
  background: string;
  text: string;
};

export type TeachPageData = {
  name: string;
  greeting: string;
  dateLine: string;
  todayClasses: TeachClass[];
  nextClass: TeachClass | null;
  week: { date: string; label: string; classes: TeachClass[] }[];
  days: { n: number; label: string; selected: boolean }[];
  requestNote: string | null;
  canSave: boolean;
};

export async function readTeachPage(
  actor: Actor & { schoolId: string },
  input: { today?: string } = {},
): Promise<TeachPageData | null> {
  const school = await pool.query<{ time_zone: string }>(`select time_zone from schools where id = $1`, [actor.schoolId]);
  const today = input.today ?? todayInZone(school.rows[0]?.time_zone ?? "Asia/Yangon");
  const week = weekDates(weekStart(today));

  return withActorSchool(actor, async (client) => {
    const teacher = await client.query<{ id: string; name: string }>(
      `select id, name from teachers where user_id = $1 and school_id = $2 and active = true`,
      [actor.userId, actor.schoolId],
    );
    if (!teacher.rows[0]) return null;
    const teacherId = teacher.rows[0].id;
    const settings = await client.query<{ closed_weekdays: number[] }>(
      `select closed_weekdays from school_settings where school_id = $1`,
      [actor.schoolId],
    );
    const closed = new Set(settings.rows[0]?.closed_weekdays ?? []);
    const available = await client.query<{ weekday: number }>(
      `select weekday from teacher_availability where teacher_id = $1 and school_id = $2 order by weekday`,
      [teacherId, actor.schoolId],
    );
    const selected = new Set(available.rows.map((row) => row.weekday));
    const request = await client.query<{ requested_weekdays: number[] }>(
      `select requested_weekdays from availability_requests where teacher_id = $1 and school_id = $2`,
      [teacherId, actor.schoolId],
    );
    const version = await client.query<{ id: string }>(
      `select id from timetable_versions where school_id = $1 and status = 'published'`,
      [actor.schoolId],
    );
    const sessions = version.rows[0]
      ? await client.query<{
          id: string;
          date: string;
          start_time: string;
          course: string;
          room: string;
          background: string;
          text: string;
        }>(
          `select s.id, s.date::text, sl.start_time::text, c.name as course, r.name as room,
                  c.background_colour as background, c.text_colour as text
           from sessions s
           join batches b on b.id = s.batch_id
           join courses c on c.id = b.course_id
           join rooms r on r.id = s.room_id
           join time_slots sl on sl.id = s.slot_id
           where s.school_id = $4 and s.version_id = $1 and s.teacher_id = $2 and s.status = 'planned' and s.date >= $3
           order by s.date, sl.start_time`,
          [version.rows[0].id, teacherId, today, actor.schoolId],
        )
      : { rows: [] };

    const classes = sessions.rows.map((row) => ({
      id: row.id,
      date: row.date,
      start: clockTime(row.start_time),
      course: row.course,
      room: row.room,
      background: row.background,
      text: row.text,
    }));
    const todayClasses = classes.filter((item) => item.date === today);
    const requested = request.rows[0]?.requested_weekdays ?? null;
    const removed = requested
      ? [...selected].filter((day) => !requested.includes(day)).map((day) => weekdayName(day))
      : [];

    return {
      name: teacher.rows[0].name,
      greeting: helloLine(teacher.rows[0].name),
      dateLine: phoneDate(today),
      todayClasses,
      nextClass: todayClasses.length ? null : (classes[0] ?? null),
      week: week.map((date) => ({
        date,
        label: phoneDate(date),
        classes: classes.filter((item) => item.date === date),
      })),
      days: WEEKDAYS.filter((day) => !closed.has(day.n)).map((day) => ({
        n: day.n,
        label: day.label,
        selected: selected.has(day.n),
      })),
      requestNote: removed.length
        ? `The office will check this. You asked to stop teaching on ${removed.join(" and ")}.`
        : null,
      canSave: actor.schoolStatus === "active",
    };
  });
}
