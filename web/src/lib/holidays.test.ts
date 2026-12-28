import { config } from "dotenv";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { loadActorForTest } from "./saves";
import { pool } from "./db";
import { confirmedHolidayDates } from "./holiday-read";
import {
  confirmHolidayYear,
  HolidayError,
  loadHolidayDraft,
  saveHoliday,
  saveMyCalendar,
} from "./holiday-save";

config({ path: "../.env" });
const owner = new Pool({ connectionString: process.env.DATABASE_OWNER_URL });

type Ids = { nvId: string; hillId: string };
let ids: Ids;

beforeAll(async () => {
  const schools = await owner.query<{ id: string; short_name: string }>(`select id, short_name from schools`);
  ids = {
    nvId: schools.rows.find((row) => row.short_name === "new-vision")!.id,
    hillId: schools.rows.find((row) => row.short_name === "hill-school")!.id,
  };
});

afterAll(async () => {
  await pool.end();
  await owner.end();
});

describe("holidays", () => {
  test("changing My calendar changes no session", async () => {
    const teacher = await loadActorForTest("user-nv-hnin", ids.nvId);
    const before = await owner.query<{ id: string; date: string }>(
      `select id, date::text from sessions where school_id = $1 order by id`,
      [ids.nvId],
    );
    await saveMyCalendar(teacher, "TH");
    const after = await owner.query<{ id: string; date: string }>(
      `select id, date::text from sessions where school_id = $1 order by id`,
      [ids.nvId],
    );
    expect(after.rows).toEqual(before.rows);
    await saveMyCalendar(teacher, "MM");
  });

  test("confirming or correcting a holiday in one school changes nothing in another", async () => {
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const nvBefore = await owner.query(`select date::text, name, status from holidays where school_id = $1 order by date, name`, [
      ids.nvId,
    ]);
    await saveHoliday(hill, {
      date: "2027-02-12",
      name: "Hill Union Day",
      status: "confirmed",
    });
    await confirmHolidayYear(hill, "2027");
    const nvAfter = await owner.query(`select date::text, name, status from holidays where school_id = $1 order by date, name`, [
      ids.nvId,
    ]);
    expect(nvAfter.rows).toEqual(nvBefore.rows);
    await owner.query(`delete from holidays where school_id = $1 and name = 'Hill Union Day'`, [ids.hillId]);
  });

  test("an unconfirmed year blocks nothing", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    await loadHolidayDraft(admin, "MM", "2026");
    const blocked = await confirmedHolidayDates(admin as typeof admin & { schoolId: string });
    expect([...blocked].some((date) => date.startsWith("2026-"))).toBe(false);
    await owner.query(`delete from holidays where school_id = $1 and date >= '2026-01-01' and date < '2027-01-01'`, [
      ids.nvId,
    ]);
    await owner.query(`delete from holiday_years where school_id = $1 and year = 2026`, [ids.nvId]);
    await owner.query(`update schools set region = 'MM' where id = $1`, [ids.nvId]);
  });

  test("a confirmed holiday lists the affected sessions", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const session = await owner.query<{ date: string }>(
      `select date::text from sessions where school_id = $1 and status = 'planned' order by date limit 1`,
      [ids.nvId],
    );
    const date = session.rows[0].date;
    await saveHoliday(admin, { date, name: "Test closing day", status: "school_closing_day" });
    const moves = await owner.query<{ from_date: string; suggested_date: string }>(
      `select from_date::text, suggested_date::text from holiday_session_moves where school_id = $1`,
      [ids.nvId],
    );
    expect(moves.rowCount).toBeGreaterThan(0);
    expect(moves.rows[0].from_date).toBe(date);
    expect(moves.rows[0].suggested_date).not.toBe(date);
    const still = await owner.query(`select 1 from sessions where school_id = $1 and date = $2 and status = 'planned'`, [
      ids.nvId,
      date,
    ]);
    expect(still.rowCount).toBeGreaterThan(0);
    await owner.query(`delete from holiday_session_moves where school_id = $1`, [ids.nvId]);
    await owner.query(`delete from holidays where school_id = $1 and name = 'Test closing day'`, [ids.nvId]);
  });

  test("a second school cannot change another school's holiday", async () => {
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const nvHoliday = await owner.query<{ id: string; name: string }>(
      `select id, name from holidays where school_id = $1 limit 1`,
      [ids.nvId],
    );
    await expect(
      saveHoliday(hill, {
        id: nvHoliday.rows[0].id,
        date: "2027-04-10",
        name: "Changed",
        status: "confirmed",
      }),
    ).rejects.toBeInstanceOf(HolidayError);
    const still = await owner.query<{ name: string }>(`select name from holidays where id = $1`, [nvHoliday.rows[0].id]);
    expect(still.rows[0].name).toBe(nvHoliday.rows[0].name);
  });
});
