import "server-only";
import type { PoolClient } from "pg";
import type { Actor } from "./access";
import { withActorSchool } from "./access";
import { pool } from "./db";
import { addDays, clockInZone } from "./holiday-dates";
import { clockTime } from "./setup-read";
import {
  classCountLine,
  closedNote,
  dateLine,
  greetingFor,
  groupHolidays,
  holidaySentence,
  nextTeachingDay,
  pickAttention,
  type MissingClass,
  type TodayClass,
  type UnplacedBatch,
} from "./today";
import { dayLabel } from "./timetable";
import { isoWeekday, weekdayName } from "./weekdays";

export type TodaySlotRow = {
  id: string;
  start: string;
  classes: TodayClass[];
};

export type TodayPageData = {
  today: string;
  greeting: string;
  dateLine: string;
  closedNote: string | null;
  teachingDay: string;
  slots: TodaySlotRow[];
  attention: ReturnType<typeof pickAttention>;
  holiday: { sentence: string; href: string } | null;
  requests: { teacher: string; sentence: string; classes: string[] }[];
};

export async function readTodayPage(
  actor: Actor & { schoolId: string },
  input: { now?: Date; today?: string; hour?: number } = {},
): Promise<TodayPageData> {
  const school = await pool.query<{ region: string; time_zone: string }>(
    `select region, time_zone from schools where id = $1`,
    [actor.schoolId],
  );
  const timeZone = school.rows[0]?.time_zone ?? "Asia/Yangon";
  const region = school.rows[0]?.region ?? "MM";
  const clock = clockInZone(timeZone, input.now ?? new Date());
  const today = input.today ?? clock.date;
  const hour = input.hour ?? clock.hour;
  const tomorrow = addDays(today, 1);
  const soon = addDays(today, 14);
  const year = Number(today.slice(0, 4));

  return withActorSchool(actor, async (client) => {
    const settings = await client.query<{ closed_weekdays: number[] }>(
      `select closed_weekdays from school_settings where school_id = $1`,
      [actor.schoolId],
    );
    const closedWeekdays = settings.rows[0]?.closed_weekdays ?? [];
    const version = await client.query<{ id: string }>(
      `select id from timetable_versions where school_id = $1 and status = 'published'`,
      [actor.schoolId],
    );
    const versionId = version.rows[0]?.id ?? null;
    const slots = await client.query<{ id: string; start_time: string }>(
      `select id, start_time::text from time_slots where school_id = $1 and active = true order by sort_order, start_time`,
      [actor.schoolId],
    );
    const rooms = await client.query<{ id: string }>(
      `select id from rooms where school_id = $1 and active = true order by number limit 1`,
      [actor.schoolId],
    );
    const roomId = rooms.rows[0]?.id ?? "";
    const years = await client.query<{ year: number; confirmed_at: Date | null }>(
      `select year, confirmed_at from holiday_years where region = $1 and year in ($2, $3) and school_id = $4`,
      [region, year, year + 1, actor.schoolId],
    );
    const holidays = await client.query<{ date: string; name: string }>(
      `select h.date::text, h.name
       from holidays h
       where h.region = $1 and h.school_id = $2 and h.confirmed = true
       order by h.date, h.name`,
      [region, actor.schoolId],
    );
    const holidayDates = new Set(holidays.rows.map((row) => row.date));
    const todayHoliday = holidays.rows.find((row) => row.date === today)?.name ?? null;
    const closed = closedWeekdays.includes(isoWeekday(today));
    const special = closed || Boolean(todayHoliday);
    const teachingDay = special ? nextTeachingDay(today, closedWeekdays, holidayDates) : today;

    const sessions = versionId
      ? await client.query<{
          id: string;
          batch_id: string;
          date: string;
          slot_id: string | null;
          teacher_id: string | null;
          room_id: string | null;
          course: string;
          background: string;
          text: string;
          teacher: string | null;
          room: string | null;
          start_time: string | null;
        }>(
          `select s.id, s.batch_id, s.date::text, s.slot_id, s.teacher_id, s.room_id,
                  c.name as course, c.background_colour as background, c.text_colour as text,
                  t.name as teacher, r.name as room, sl.start_time::text
           from sessions s
           join batches b on b.id = s.batch_id
           join courses c on c.id = b.course_id
           left join teachers t on t.id = s.teacher_id
           left join rooms r on r.id = s.room_id
           left join time_slots sl on sl.id = s.slot_id
           where s.school_id = $5 and s.version_id = $1 and s.status = 'planned' and s.date in ($2, $3, $4)
           order by s.date, sl.start_time, r.number, c.name`,
          [versionId, today, tomorrow, teachingDay, actor.schoolId],
        )
      : { rows: [] };

    const asClass = (row: (typeof sessions.rows)[number]): TodayClass => ({
      id: row.id,
      batchId: row.batch_id,
      course: row.course,
      background: row.background,
      text: row.text,
      room: row.room,
      teacher: row.teacher,
      slotId: row.slot_id,
      date: row.date,
      start: row.start_time ? clockTime(row.start_time) : null,
    });

    const todayClasses = sessions.rows.filter((row) => row.date === today).map(asClass);
    const bookClasses = sessions.rows.filter((row) => row.date === teachingDay).map(asClass);
    const missing = sessions.rows
      .filter((row) => (row.date === today || row.date === tomorrow) && row.slot_id && row.start_time && (!row.teacher_id || !row.room_id))
      .map((row) => asClass(row) as MissingClass)
      .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.course.localeCompare(b.course));

    const openDays = await client.query<{ year: number }>(
      `select distinct extract(year from date)::int as year
       from holidays
       where school_id = $1 and region = $2 and confirmed = false
         and extract(year from date) in ($3, $4)`,
      [actor.schoolId, region, year, year + 1],
    );
    const unconfirmedYears = [year, year + 1].filter(
      (item) =>
        !years.rows.some((row) => row.year === item && row.confirmed_at) ||
        openDays.rows.some((row) => row.year === item),
    );

    const batches = versionId
      ? await client.query<{ id: string; code: string; course: string; start_date: string }>(
          `select b.id, b.code, c.name as course, b.start_date::text
           from batches b
           join courses c on c.id = b.course_id
           left join placements p on p.batch_id = b.id and p.version_id = $1
           where b.school_id = $4 and b.active = true
             and b.start_date >= $2 and b.start_date <= $3
             and (
               p.id is null
               or p.teacher_id is null
               or p.room_id is null
               or p.slot_id is null
               or (select count(*) from sessions s where s.batch_id = b.id and s.version_id = $1 and s.status = 'planned') < b.total_sessions
             )
           order by b.start_date, b.code`,
          [versionId, today, soon, actor.schoolId],
        )
      : { rows: [] };

    const upcoming = groupHolidays(holidays.rows.filter((row) => row.date >= today));
    const nextHoliday = upcoming[0] ?? null;
    const requests = await readAvailabilityRequests(client, actor.schoolId, versionId, today);

    return {
      today,
      greeting: greetingFor(hour, actor.name),
      dateLine: special
        ? `${weekdayDate(today)}. ${closedNote({
            today,
            closed,
            holidayName: todayHoliday,
            nextDay: teachingDay,
          })}`
        : dateLine(today, todayClasses.length),
      closedNote: special ? `Classes for ${weekdayDate(teachingDay)}. ${classCountLine(bookClasses.length)}` : null,
      teachingDay,
      slots: slots.rows.map((slot) => ({
        id: slot.id,
        start: clockTime(slot.start_time),
        classes: bookClasses.filter((item) => item.slotId === slot.id),
      })),
      attention: pickAttention({
        missing,
        unconfirmedYears,
        batches: batches.rows.map(
          (row): UnplacedBatch => ({
            id: row.id,
            code: row.code,
            course: row.course,
            startDate: row.start_date,
          }),
        ),
        today,
        roomId,
      }),
      holiday: nextHoliday
        ? {
            sentence: holidaySentence(nextHoliday.name, nextHoliday.start, nextHoliday.end),
            href: `/holidays?year=${nextHoliday.start.slice(0, 4)}&month=${Number(nextHoliday.start.slice(5, 7))}`,
          }
        : { sentence: "No holiday is coming.", href: "/holidays" },
      requests,
    };
  });
}

function weekdayDate(date: string) {
  return `${weekdayName(isoWeekday(date))} ${dayLabel(date)}`;
}

async function readAvailabilityRequests(
  client: PoolClient,
  schoolId: string,
  versionId: string | null,
  today: string,
) {
  const rows = await client.query<{ teacher_id: string; name: string; requested_weekdays: number[] }>(
    `select r.teacher_id, t.name, r.requested_weekdays
     from availability_requests r
     join teachers t on t.id = r.teacher_id
     where r.school_id = $1
     order by t.name`,
    [schoolId],
  );
  const requests = [];
  for (const row of rows.rows) {
    const current = await client.query<{ weekday: number }>(
      `select weekday from teacher_availability where teacher_id = $1 and school_id = $2`,
      [row.teacher_id, schoolId],
    );
    const removed = current.rows
      .map((item) => item.weekday)
      .filter((day) => !row.requested_weekdays.includes(day));
    const classes =
      versionId && removed.length
        ? await client.query<{ date: string; start_time: string; course: string; room: string }>(
            `select s.date::text, sl.start_time::text, c.name as course, r.name as room
             from sessions s
             join batches b on b.id = s.batch_id
             join courses c on c.id = b.course_id
             join rooms r on r.id = s.room_id
             join time_slots sl on sl.id = s.slot_id
             where s.school_id = $4 and s.version_id = $1 and s.teacher_id = $2 and s.status = 'planned' and s.date >= $3
             order by s.date, sl.start_time`,
            [versionId, row.teacher_id, today, schoolId],
          )
        : { rows: [] };
    const affected = classes.rows
      .filter((item) => removed.includes(isoWeekday(item.date)))
      .map(
        (item) =>
          `${item.course}, ${weekdayDate(item.date)} at ${clockTime(item.start_time)}, ${item.room}.`,
      );
    requests.push({
      teacher: row.name,
      sentence: `${row.name} asked to stop teaching on ${removed.map((day) => weekdayName(day)).join(" and ")}. These classes stay as they are until the office checks.`,
      classes: affected,
    });
  }
  return requests;
}
