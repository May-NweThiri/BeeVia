import "server-only";
import type { PoolClient } from "pg";
import { canWrite, type Actor } from "./access";
import { pool } from "./db";
import { readDraft, listDraftRegions } from "./holiday-drafts";
import { addDays } from "./holiday-dates";
import { isoWeekday } from "./weekdays";
import { withSchool } from "acadehive-db";

export class HolidayError extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}

function refuse(message: string, field?: string): never {
  throw new HolidayError(message, field);
}

function requireSchool(actor: Actor): asserts actor is Actor & { schoolId: string } {
  if (!actor.schoolId) refuse("You cannot open this page.");
}

function requireAdminWrite(actor: Actor) {
  requireSchool(actor);
  if (actor.role !== "admin") refuse("You cannot change this school.");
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

async function schoolRegion(schoolId: string) {
  const result = await pool.query<{ region: string }>(`select region from schools where id = $1`, [schoolId]);
  return result.rows[0]?.region ?? "";
}

function knownRegion(region: string) {
  if (!listDraftRegions().some((item) => item.code === region)) refuse("Please choose a region.", "region");
  return region;
}

function isoDate(value: string, field = "date") {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) refuse("Please choose a date.", field);
  return value;
}

export async function saveMyCalendar(actor: Actor, region: string) {
  requireSchool(actor);
  knownRegion(region);
  await pool.query(`update users set display_region = $1, updated_at = now() where id = $2`, [region, actor.userId]);
}

export async function loadHolidayDraft(actor: Actor, region: string, yearValue: string) {
  requireAdminWrite(actor);
  const year = Number(yearValue);
  if (![2026, 2027, 2028].includes(year)) refuse("Please choose 2026, 2027 or 2028.", "year");
  knownRegion(region);
  const draft = readDraft(region, year);

  await withAdmin(actor, async (client) => {
    await pool.query(`update schools set region = $1 where id = $2`, [region, actor.schoolId]);
    const existing = await client.query(
      `select 1 from holiday_years where school_id = $1 and region = $2 and year = $3`,
      [actor.schoolId, region, year],
    );
    if (!existing.rowCount) {
      await client.query(
        `insert into holiday_years (school_id, region, year) values ($1, $2, $3)`,
        [actor.schoolId, region, year],
      );
      for (const day of draft) {
        await client.query(
          `insert into holidays (school_id, date, name, region, status)
           values ($1, $2, $3, $4, 'confirmed')
           on conflict (school_id, date, name) do nothing`,
          [actor.schoolId, day.date, day.name, region],
        );
      }
    }
    await audit(client, actor, "save", `holiday draft ${region} ${year}`);
  });
}

export async function saveHoliday(
  actor: Actor,
  input: { id?: string; date: string; name: string; status: string },
) {
  requireAdminWrite(actor);
  const date = isoDate(input.date);
  const name = input.name.trim();
  if (!name) refuse("Please type a name.", "name");
  const status = input.status === "estimated" || input.status === "school_closing_day" ? input.status : "confirmed";
  const region = await schoolRegion(actor.schoolId!);
  const year = Number(date.slice(0, 4));

  await withAdmin(actor, async (client) => {
    await ensureYear(client, actor.schoolId!, region, year);
    if (input.id) {
      const current = await client.query<{ date: string }>(`select date::text from holidays where id = $1`, [input.id]);
      if (!current.rowCount) refuse("You cannot change this school.");
      await client.query(`update holidays set date = $2, name = $3, status = $4 where id = $1`, [
        input.id,
        date,
        name,
        status,
      ]);
      await queueMovesIfConfirmed(client, actor.schoolId!, region, current.rows[0].date);
      await queueMovesIfConfirmed(client, actor.schoolId!, region, date);
      await audit(client, actor, "save", `holiday ${name}`);
    } else {
      await client.query(
        `insert into holidays (school_id, date, name, region, status) values ($1, $2, $3, $4, $5)`,
        [actor.schoolId, date, name, region, status],
      );
      await queueMovesIfConfirmed(client, actor.schoolId!, region, date);
      await audit(client, actor, "add", `holiday ${name}`);
    }
  });
}

export async function removeHoliday(actor: Actor, id: string) {
  requireAdminWrite(actor);
  const region = await schoolRegion(actor.schoolId!);
  await withAdmin(actor, async (client) => {
    const current = await client.query<{ date: string; name: string }>(
      `select date::text, name from holidays where id = $1`,
      [id],
    );
    if (!current.rowCount) refuse("You cannot change this school.");
    await client.query(`delete from holidays where id = $1`, [id]);
    await client.query(`delete from holiday_session_moves where holiday_date = $1`, [current.rows[0].date]);
    await queueMovesIfConfirmed(client, actor.schoolId!, region, current.rows[0].date);
    await audit(client, actor, "remove", `holiday ${current.rows[0].name}`);
  });
}

export async function confirmHolidayYear(actor: Actor, yearValue: string) {
  requireAdminWrite(actor);
  const year = Number(yearValue);
  if (!Number.isInteger(year)) refuse("Please choose a year.", "year");
  const region = await schoolRegion(actor.schoolId!);

  await withAdmin(actor, async (client) => {
    const yearRow = await client.query(
      `select 1 from holiday_years where school_id = $1 and region = $2 and year = $3`,
      [actor.schoolId, region, year],
    );
    if (!yearRow.rowCount) refuse("Load the draft list before you confirm this year.");
    await client.query(
      `update holiday_years set confirmed_at = now(), confirmed_by = $1
       where school_id = $2 and region = $3 and year = $4`,
      [actor.userId, actor.schoolId, region, year],
    );
    await client.query(`update school_settings set holidays_checked = true where school_id = $1`, [actor.schoolId]);
    const dates = await client.query<{ date: string }>(
      `select distinct date::text from holidays where region = $1 and extract(year from date) = $2`,
      [region, year],
    );
    for (const row of dates.rows) {
      await queueMoves(client, actor.schoolId!, row.date);
    }
    await audit(client, actor, "save", `confirm holidays ${year}`);
  });
}

export async function approveHolidayMoves(actor: Actor) {
  requireAdminWrite(actor);
  await withAdmin(actor, async (client) => {
    const moves = await client.query<{ id: string; session_id: string; from_date: string; suggested_date: string }>(
      `select id, session_id, from_date::text, suggested_date::text from holiday_session_moves`,
    );
    for (const move of moves.rows) {
      await client.query(
        `update sessions set date = $1, moved_from_date = $2 where id = $3 and status = 'planned'`,
        [move.suggested_date, move.from_date, move.session_id],
      );
    }
    await client.query(`delete from holiday_session_moves`);
    await audit(client, actor, "save", "approve holiday moves");
  });
}

async function ensureYear(client: PoolClient, schoolId: string, region: string, year: number) {
  await client.query(
    `insert into holiday_years (school_id, region, year) values ($1, $2, $3)
     on conflict (school_id, region, year) do nothing`,
    [schoolId, region, year],
  );
}

async function queueMovesIfConfirmed(client: PoolClient, schoolId: string, region: string, date: string) {
  const year = Number(date.slice(0, 4));
  const confirmed = await client.query(
    `select 1 from holiday_years where school_id = $1 and region = $2 and year = $3 and confirmed_at is not null`,
    [schoolId, region, year],
  );
  if (confirmed.rowCount) await queueMoves(client, schoolId, date);
}

async function queueMoves(client: PoolClient, schoolId: string, date: string) {
  const stillHoliday = await client.query(`select 1 from holidays where date = $1`, [date]);
  const sessions = await client.query<{
    id: string;
    batch_id: string;
    date: string;
    slot_id: string | null;
    teacher_id: string | null;
    room_id: string | null;
  }>(
    `select id, batch_id, date::text, slot_id, teacher_id, room_id
     from sessions where status = 'planned' and date = $1`,
    [date],
  );
  if (!stillHoliday.rowCount) {
    await client.query(`delete from holiday_session_moves where holiday_date = $1`, [date]);
    return;
  }
  for (const session of sessions.rows) {
    const suggested = await suggestDate(client, schoolId, session);
    await client.query(
      `insert into holiday_session_moves (school_id, session_id, from_date, suggested_date, holiday_date)
       values ($1, $2, $3, $4, $5)
       on conflict (school_id, session_id) do update
         set from_date = excluded.from_date, suggested_date = excluded.suggested_date, holiday_date = excluded.holiday_date`,
      [schoolId, session.id, session.date, suggested, date],
    );
  }
}

async function suggestDate(
  client: PoolClient,
  schoolId: string,
  session: { batch_id: string; date: string; slot_id: string | null; teacher_id: string | null; room_id: string | null },
) {
  const last = await client.query<{ date: string }>(
    `select max(date)::text as date from sessions where batch_id = $1 and status = 'planned'`,
    [session.batch_id],
  );
  const placement = await client.query<{ weekdays: number[] }>(
    `select weekdays from placements p
     join timetable_versions v on v.id = p.version_id
     where p.batch_id = $1 and v.status = 'published'`,
    [session.batch_id],
  );
  const settings = await client.query<{ closed_weekdays: number[] }>(
    `select closed_weekdays from school_settings where school_id = $1`,
    [schoolId],
  );
  const holidays = await client.query<{ date: string }>(
    `select h.date::text
     from holidays h
     join holiday_years y on y.region = h.region and y.year = extract(year from h.date)::int
     where y.confirmed_at is not null`,
  );
  const closed = settings.rows[0]?.closed_weekdays ?? [];
  const holidayDates = new Set(holidays.rows.map((row) => row.date));
  const weekdays = placement.rows[0]?.weekdays ?? [];
  let cursor = addDays(last.rows[0]?.date ?? session.date, 1);
  for (let i = 0; i < 60; i += 1) {
    const weekday = isoWeekday(cursor);
    const open = !closed.includes(weekday) && !holidayDates.has(cursor);
    const matches = weekdays.length === 0 || weekdays.includes(weekday);
    if (open && matches && (await slotFree(client, cursor, session))) return cursor;
    cursor = addDays(cursor, 1);
  }
  return cursor;
}

async function slotFree(
  client: PoolClient,
  date: string,
  session: { slot_id: string | null; teacher_id: string | null; room_id: string | null },
) {
  if (!session.slot_id) return true;
  if (session.teacher_id) {
    const teacher = await client.query(
      `select 1 from sessions where status = 'planned' and date = $1 and slot_id = $2 and teacher_id = $3`,
      [date, session.slot_id, session.teacher_id],
    );
    if (teacher.rowCount) return false;
  }
  if (session.room_id) {
    const room = await client.query(
      `select 1 from sessions where status = 'planned' and date = $1 and slot_id = $2 and room_id = $3`,
      [date, session.slot_id, session.room_id],
    );
    if (room.rowCount) return false;
  }
  return true;
}
