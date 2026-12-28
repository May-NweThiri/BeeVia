import "server-only";
import type { Actor } from "./access";
import { withActorSchool } from "./access";
import { pool } from "./db";
import { todayInZone } from "./holiday-dates";
import { classWhen, helloLine, phoneDate } from "./phone";
import { clockTime } from "./setup-read";
import { groupHolidays, holidaySentence } from "./today";
import { weekDates } from "./timetable";
import { weekStart } from "@/scheduling/dates";

export type LearnClass = {
  id: string;
  date: string;
  start: string;
  course: string;
  room: string;
  teacher: string;
  when: string;
};

export type LearnItem =
  | { kind: "class"; item: LearnClass }
  | { kind: "holiday"; date: string; name: string };

export type LearnPageData = {
  greeting: string;
  dateLine: string;
  batchCode: string | null;
  course: string | null;
  nextClass: LearnClass | null;
  laterThisWeek: LearnClass[];
  holiday: string | null;
  coming: LearnItem[];
};

export async function readLearnPage(
  actor: Actor & { schoolId: string },
  input: { today?: string } = {},
): Promise<LearnPageData> {
  const school = await pool.query<{ region: string; time_zone: string }>(
    `select region, time_zone from schools where id = $1`,
    [actor.schoolId],
  );
  const today = input.today ?? todayInZone(school.rows[0]?.time_zone ?? "Asia/Yangon");
  const region = school.rows[0]?.region ?? "MM";
  const week = new Set(weekDates(weekStart(today)));

  return withActorSchool(actor, async (client) => {
    const enrollment = await client.query<{ batch_id: string; code: string; course: string }>(
      `select b.id as batch_id, b.code, c.name as course
       from enrollments e
       join batches b on b.id = e.batch_id
       join courses c on c.id = b.course_id
       where e.student_user_id = $1
       order by b.code
       limit 1`,
      [actor.userId],
    );
    const holidays = await client.query<{ date: string; name: string }>(
      `select h.date::text, h.name
       from holidays h
       join holiday_years y on y.school_id = h.school_id and y.region = h.region
         and y.year = extract(year from h.date)::int
       where h.region = $1 and y.confirmed_at is not null and h.date >= $2
       order by h.date, h.name`,
      [region, today],
    );
    const version = await client.query<{ id: string }>(`select id from timetable_versions where status = 'published'`);
    const batch = enrollment.rows[0] ?? null;
    const sessions =
      version.rows[0] && batch
        ? await client.query<{
            id: string;
            date: string;
            start_time: string;
            course: string;
            room: string;
            teacher: string;
          }>(
            `select s.id, s.date::text, sl.start_time::text, c.name as course, r.name as room, t.name as teacher
             from sessions s
             join batches b on b.id = s.batch_id
             join courses c on c.id = b.course_id
             join rooms r on r.id = s.room_id
             join teachers t on t.id = s.teacher_id
             join time_slots sl on sl.id = s.slot_id
             where s.version_id = $1 and s.batch_id = $2 and s.status = 'planned' and s.date >= $3
             order by s.date, sl.start_time`,
            [version.rows[0].id, batch.batch_id, today],
          )
        : { rows: [] };

    const classes = sessions.rows.map((row) => ({
      id: row.id,
      date: row.date,
      start: clockTime(row.start_time),
      course: row.course,
      room: row.room,
      teacher: row.teacher,
      when: classWhen(row.date, clockTime(row.start_time)),
    }));
    const nextClass = classes[0] ?? null;
    const laterThisWeek = classes.filter((item) => week.has(item.date) && item.id !== nextClass?.id);
    const groups = groupHolidays(holidays.rows);
    const nextHoliday = groups[0] ?? null;
    const coming: LearnItem[] = [];
    const holidayDates = new Map(holidays.rows.map((row) => [row.date, row.name]));
    const dates = [...new Set([...classes.map((item) => item.date), ...holidays.rows.map((row) => row.date)])].sort();
    for (const date of dates) {
      if (holidayDates.has(date)) coming.push({ kind: "holiday", date, name: holidayDates.get(date)! });
      for (const item of classes.filter((row) => row.date === date)) coming.push({ kind: "class", item });
    }

    return {
      greeting: helloLine(actor.name),
      dateLine: phoneDate(today),
      batchCode: batch?.code ?? null,
      course: batch?.course ?? null,
      nextClass,
      laterThisWeek,
      holiday: nextHoliday ? holidaySentence(nextHoliday.name, nextHoliday.start, nextHoliday.end) : null,
      coming,
    };
  });
}
