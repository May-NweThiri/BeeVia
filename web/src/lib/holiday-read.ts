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
  confirmed: boolean;
};

export type DayKind = "school" | "public" | "closed" | "other" | "normal";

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
    const years = await client.query<{ confirmed_at: Date | null }>(
      `select confirmed_at from holiday_years where school_id = $1 and region = $2 and year = $3`,
      [actor.schoolId, schoolRegion, year],
    );
    const holidays = await client.query<SchoolHoliday>(
      `select id, date::text, name, region, status, confirmed from holidays
       where school_id = $1 and region = $2 and extract(year from date) = $3 order by date, name`,
      [actor.schoolId, schoolRegion, year],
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
       where m.school_id = $1
       order by m.from_date, sl.start_time`,
      [actor.schoolId],
    );

    const yearRow = years.rows[0];
    const closed = settings.rows[0]?.closed_weekdays ?? [];
    // Public dates are visible even before a school adopts them. Reads never change its timetable.
    const official = schoolRegion === "MM" ? readDraft("MM", year) : [];
    const additions = official.filter(
      (day) => !holidays.rows.some((saved) => saved.date === day.date && saved.name === day.name),
    );
    const other = myRegion === schoolRegion ? [] : readDraft(myRegion, year);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const days: CalendarDay[] = [];
    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const schoolNames = holidays.rows
        .filter((row) => row.date === date)
        .map((row) => holidayLabel({ ...row, confirmed: true }));
      const confirmedNames = holidays.rows.filter((row) => row.date === date && row.confirmed);
      const publicNames = additions.filter((row) => row.date === date).map((row) => row.name);
      const otherNames = other.filter((row) => row.date === date).map((row) => row.name);
      const closedDay = closed.includes(isoWeekday(date));
      const names = [...schoolNames, ...publicNames];
      if (closedDay) names.push("Closed");
      for (const name of otherNames) {
        if (!names.includes(name)) names.push(name);
      }
      let kind: DayKind = "normal";
      if (confirmedNames.length) kind = "school";
      else if (publicNames.length || schoolNames.length) kind = "public";
      else if (otherNames.length) kind = "other";
      else if (closedDay) kind = "closed";
      days.push({
        date,
        day,
        kind,
        names,
      });
    }

    const regions = listDraftRegions();
    for (const code of [schoolRegion, myRegion]) {
      if (code && !regions.some((item) => item.code === code)) {
        regions.unshift({ code, name: regionName(code) });
      }
    }

    return {
      schoolRegion,
      schoolRegionName: regionName(schoolRegion),
      myRegion,
      myRegionName: regionName(myRegion),
      regions,
      closedWeekdays: closed,
      yearConfirmed: Boolean(yearRow) && holidays.rows.length > 0 && holidays.rows.every((row) => row.confirmed),
      yearLoaded: Boolean(yearRow),
      holidays: holidays.rows,
      officialAvailable: official.length > 0,
      additions,
      days,
      moves: moves.rows,
      timeZone: school.rows[0]?.time_zone ?? "Asia/Yangon",
    };
  });
}

export function holidayLabel(holiday: { name: string; status: HolidayStatus; confirmed?: boolean }) {
  const kind =
    holiday.status === "estimated"
      ? `${holiday.name} (estimated)`
      : holiday.status === "school_closing_day"
        ? `${holiday.name} (school closing day)`
        : holiday.name;
  return holiday.confirmed === false ? `${kind} (not confirmed)` : kind;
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
       where h.school_id = $1 and h.region = $2 and h.confirmed = true`,
      [actor.schoolId, region],
    );
    return new Set(result.rows.map((row) => row.date));
  });
}
