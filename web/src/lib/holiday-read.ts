import "server-only";
import type { Actor } from "./access";
import { withActorSchool } from "./access";
import { pool } from "./db";
import { listDraftRegions, readDraft, regionName } from "./holiday-drafts";
import { isoWeekday } from "./weekdays";

export type HolidayStatus = "confirmed" | "estimated" | "school_closing_day";

export type SchoolHoliday = {
  id: string;
  date: string;
  name: string;
  region: string;
  status: HolidayStatus;
};

export type DayKind = "school" | "closed" | "other" | "normal";

export type CalendarDay = {
  date: string;
  day: number;
  kind: DayKind;
  names: string[];
};

export async function readHolidayPage(
  actor: Actor & { schoolId: string },
  year: number,
  month: number,
) {
  const school = await pool.query<{ region: string; time_zone: string }>(
    `select region, time_zone from schools where id = $1`,
    [actor.schoolId],
  );
  const person = await pool.query<{ display_region: string | null }>(
    `select display_region from users where id = $1`,
    [actor.userId],
  );
  const schoolRegion = school.rows[0]?.region ?? "MM";
  const myRegion = person.rows[0]?.display_region || schoolRegion;

  return withActorSchool(actor, async (client) => {
    const settings = await client.query<{ closed_weekdays: number[] }>(
      `select closed_weekdays from school_settings where school_id = $1`,
      [actor.schoolId],
    );
    const years = await client.query<{ year: number; region: string; confirmed_at: Date | null }>(
      `select year, region, confirmed_at from holiday_years where region = $1 order by year`,
      [schoolRegion],
    );
    const holidays = await client.query<SchoolHoliday>(
      `select id, date::text, name, region, status from holidays where region = $1 order by date, name`,
      [schoolRegion],
    );
    const moves = await client.query<{
      id: string;
      session_id: string;
      from_date: string;
      suggested_date: string;
      holiday_date: string;
      batch: string;
      teacher: string | null;
      room: string | null;
      start_time: string | null;
    }>(
      `select m.id, m.session_id, m.from_date::text, m.suggested_date::text, m.holiday_date::text,
              b.code as batch, t.name as teacher, r.name as room, sl.start_time::text
       from holiday_session_moves m
       join sessions s on s.id = m.session_id
       join batches b on b.id = s.batch_id
       left join teachers t on t.id = s.teacher_id
       left join rooms r on r.id = s.room_id
       left join time_slots sl on sl.id = s.slot_id
       order by m.from_date, sl.start_time`,
    );

    const yearRow = years.rows.find((row) => row.year === year);
    const closed = settings.rows[0]?.closed_weekdays ?? [];
    const other = myRegion === schoolRegion ? [] : readDraft(myRegion, year);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const days: CalendarDay[] = [];
    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const schoolNames = holidays.rows.filter((row) => row.date === date).map(holidayLabel);
      const otherNames = other.filter((row) => row.date === date).map((row) => row.name);
      const closedDay = closed.includes(isoWeekday(date));
      const names = [...schoolNames];
      if (closedDay) names.push("Closed");
      for (const name of otherNames) {
        if (!names.includes(name)) names.push(name);
      }
      let kind: DayKind = "normal";
      if (schoolNames.length) kind = "school";
      else if (otherNames.length) kind = "other";
      else if (closedDay) kind = "closed";
      days.push({
        date,
        day,
        kind,
        names,
      });
    }

    return {
      schoolRegion,
      schoolRegionName: regionName(schoolRegion),
      myRegion,
      myRegionName: regionName(myRegion),
      regions: listDraftRegions(),
      closedWeekdays: closed,
      yearConfirmed: Boolean(yearRow?.confirmed_at),
      yearLoaded: Boolean(yearRow),
      holidays: holidays.rows.filter((row) => row.date.startsWith(String(year))),
      days,
      moves: moves.rows,
      timeZone: school.rows[0]?.time_zone ?? "Asia/Yangon",
    };
  });
}

export function holidayLabel(holiday: { name: string; status: HolidayStatus }) {
  if (holiday.status === "estimated") return `${holiday.name} (estimated)`;
  if (holiday.status === "school_closing_day") return `${holiday.name} (school closing day)`;
  return holiday.name;
}

export function calendarNote(schoolRegion: string, myRegion: string) {
  if (schoolRegion === myRegion) return "The school follows this calendar.";
  return `This changes only what you see. The school still follows ${regionName(schoolRegion)} holidays.`;
}

export async function confirmedHolidayDates(actor: Actor & { schoolId: string }) {
  return withActorSchool(actor, async (client) => {
    const school = await pool.query<{ region: string }>(`select region from schools where id = $1`, [actor.schoolId]);
    const region = school.rows[0]?.region ?? "";
    const result = await client.query<{ date: string }>(
      `select h.date::text
       from holidays h
       join holiday_years y on y.school_id = h.school_id and y.region = h.region
         and y.year = extract(year from h.date)::int
       where h.region = $1 and y.confirmed_at is not null`,
      [region],
    );
    return new Set(result.rows.map((row) => row.date));
  });
}
