import { config } from "dotenv";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { loadActorForTest } from "./saves";
import { pool } from "./db";
import { readDraft } from "./holiday-drafts";
import { confirmedHolidayDates, readHolidayPage } from "./holiday-read";
import {
  confirmHolidayDay,
  confirmHolidayYear,
  HolidayError,
  loadHolidayDraft,
  saveHoliday,
  saveMyCalendar,
} from "./holiday-save";
import { randomUUID } from "node:crypto";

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

  test("the Myanmar draft follows the official gazette", () => {
    const current = readDraft("MM", 2026);
    const next = readDraft("MM", 2027);
    expect(current).toHaveLength(32);
    expect(current.filter((day) => day.date === "2026-03-02").map((day) => day.name)).toEqual([
      "Full Moon Day of Tabaung", "Peasants' Day",
    ]);
    expect(current.map((day) => day.date)).toEqual(
      expect.arrayContaining([
        "2026-01-02",
        "2026-02-13",
        "2026-02-16",
        "2026-04-11",
        "2026-04-19",
        "2026-05-28",
        "2026-11-08",
      ]),
    );
    expect(current.some((row) => row.name.includes("estimated"))).toBe(false);
    expect(new Set(next.map((row) => row.date)).size).toBe(32);
    expect(next.map((row) => row.date)).toEqual(
      expect.arrayContaining(["2027-01-08", "2027-02-07", "2027-03-01", "2027-04-10", "2027-04-18", "2027-12-28"]),
    );
    expect(next.some((row) => /Eid|Deepavali|Diwali/i.test(row.name))).toBe(false);
    expect(readDraft("MM", 2028)).toEqual([]);
  });

  test("Myanmar dates appear before loading and a draft does not block classes", async () => {
    const admin = { ...await loadActorForTest("user-nv-admin", ids.nvId), schoolId: ids.nvId };
    const hill = { ...await loadActorForTest("user-hill-admin", ids.hillId), schoolId: ids.hillId };
    const before = await readHolidayPage(admin, 2026, 11);
    expect(before.days[7]).toMatchObject({ kind: "public", names: ["Deepavali"] });
    const other = await readHolidayPage(hill, 2026, 11);
    try {
      await loadHolidayDraft(admin, "MM", "2026");
      await loadHolidayDraft(admin, "MM", "2026");
      const loaded = await readHolidayPage(admin, 2026, 3);
      expect(loaded.holidays).toHaveLength(32);
      expect(loaded.days[1].names).toEqual(["Full Moon Day of Tabaung", "Peasants' Day"]);
      expect(loaded.yearConfirmed).toBe(false);
      expect((await readHolidayPage(hill, 2026, 11)).holidays).toEqual(other.holidays);
      const blocked = await confirmedHolidayDates(admin);
      expect([...blocked].some((date) => date.startsWith("2026-"))).toBe(false);
      expect(blocked.has("2027-04-12")).toBe(true);
    } finally {
      await owner.query(`delete from holidays where school_id = $1 and region = 'MM' and extract(year from date) = 2026
                         and not (id = any($2::uuid[]))`, [ids.nvId, before.holidays.map((row) => row.id)]);
      if (!before.yearLoaded) {
        await owner.query(`delete from holiday_years where school_id = $1 and region = 'MM' and year = 2026`, [ids.nvId]);
      }
    }
  });

  test("loading a draft does not overwrite a year that is already loaded", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const before = await owner.query<{ date: string; name: string }>(
      `select date::text, name from holidays where school_id = $1 and date >= '2027-01-01' and date < '2028-01-01' order by date, name`,
      [ids.nvId],
    );
    await loadHolidayDraft(admin, "MM", "2027");
    const after = await owner.query<{ date: string; name: string }>(
      `select date::text, name from holidays where school_id = $1 and date >= '2027-01-01' and date < '2028-01-01' order by date, name`,
      [ids.nvId],
    );
    expect(after.rows).toEqual(before.rows);
    expect(after.rows.some((row) => row.date === "2027-01-08")).toBe(false);
  });

  test("an unpublished list cannot create an empty holiday year", async () => {
    const hill = { ...await loadActorForTest("user-hill-admin", ids.hillId), schoolId: ids.hillId };
    await expect(loadHolidayDraft(hill, "MM", "2028")).rejects.toThrow("not available");
    expect((await readHolidayPage(hill, 2028, 1)).yearLoaded).toBe(false);
  });

  test("only an admin can adopt additions, without moving classes or changing another school", async () => {
    const admin = { ...await loadActorForTest("user-nv-admin", ids.nvId), schoolId: ids.nvId };
    const hill = { ...await loadActorForTest("user-hill-admin", ids.hillId), schoolId: ids.hillId };
    const teacher = await loadActorForTest("user-nv-hnin", ids.nvId);
    const before = await readHolidayPage(admin, 2027, 1);
    const other = await readHolidayPage(hill, 2027, 1);
    const classes = async () => (await owner.query(`select id, date from sessions order by id`)).rows;
    const original = await classes();
    expect(before.days[3]).toMatchObject({ kind: "public", names: ["Independence Day"] });
    await expect(confirmHolidayYear(teacher, "2027", true)).rejects.toBeInstanceOf(HolidayError);
    try {
      await confirmHolidayYear(admin, "2027", true);
      await confirmHolidayYear(admin, "2027", true);
      const updated = await readHolidayPage(admin, 2027, 1);
      expect(updated.holidays).toHaveLength(32);
      expect(updated.additions).toEqual([]);
      expect(updated.days[3].kind).toBe("school");
      expect(updated.moves.some((move) => move.from_date === "2027-01-04")).toBe(true);
      expect(await classes()).toEqual(original);
      const untouched = await readHolidayPage(hill, 2027, 1);
      expect(untouched.holidays).toEqual(other.holidays);
      expect(untouched.moves).toEqual(other.moves);
    } finally {
      await owner.query(`delete from holiday_session_moves where school_id = $1 and not (id = any($2::uuid[]))`,
        [ids.nvId, before.moves.map((row) => row.id)]);
      await owner.query(`delete from holidays where school_id = $1 and region = 'MM' and extract(year from date) = 2027
                         and not (id = any($2::uuid[]))`, [ids.nvId, before.holidays.map((row) => row.id)]);
    }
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

  test("confirming one holiday day does not confirm the other days", async () => {
    const schoolId = randomUUID();
    const userId = `user-holiday-${Date.now()}`;
    await owner.query(
      `insert into schools (id, name, short_name, time_zone, region, status)
       values ($1, 'Holiday School', $2, 'Asia/Yangon', 'MM', 'active')`,
      [schoolId, `holiday-${Date.now()}`],
    );
    await owner.query(
      `insert into school_settings (school_id, closed_weekdays, max_teaching_days_per_week)
       values ($1, '{}', 5)`,
      [schoolId],
    );
    await owner.query(`insert into users (id, name, email) values ($1, 'Holiday Admin', $2)`, [
      userId,
      `${userId}@example.test`,
    ]);
    await owner.query(`insert into memberships (school_id, user_id, role) values ($1, $2, 'admin')`, [schoolId, userId]);

    try {
      const admin = await loadActorForTest(userId, schoolId);
      await loadHolidayDraft(admin, "MM", "2027");
      const page = await readHolidayPage({ ...admin, schoolId }, 2027, 1);
      const first = page.holidays.find((row) => row.date === "2027-01-01");
      const second = page.holidays.find((row) => row.date === "2027-01-04");
      expect(first?.confirmed).toBe(false);
      expect(second?.confirmed).toBe(false);
      await saveHoliday(admin, {
        id: first!.id,
        date: first!.date,
        name: first!.name,
        status: first!.status,
      });
      const blocked = await confirmedHolidayDates({ ...admin, schoolId });
      expect(blocked.has("2027-01-01")).toBe(true);
      expect(blocked.has("2027-01-04")).toBe(false);
      const after = await readHolidayPage({ ...admin, schoolId }, 2027, 1);
      expect(after.holidays.find((row) => row.id === first!.id)?.confirmed).toBe(true);
      expect(after.holidays.find((row) => row.id === second!.id)?.confirmed).toBe(false);
      expect(after.yearConfirmed).toBe(false);

      const hill = await loadActorForTest("user-hill-admin", ids.hillId);
      await expect(confirmHolidayDay(hill, second!.id)).rejects.toBeInstanceOf(HolidayError);
      const still = await owner.query<{ confirmed: boolean }>(`select confirmed from holidays where id = $1`, [second!.id]);
      expect(still.rows[0].confirmed).toBe(false);

      await confirmHolidayDay(admin, second!.id);
      const afterConfirm = await confirmedHolidayDates({ ...admin, schoolId });
      expect(afterConfirm.has("2027-01-04")).toBe(true);
      expect((await readHolidayPage({ ...admin, schoolId }, 2027, 1)).yearConfirmed).toBe(false);
    } finally {
      await owner.query(`delete from holiday_session_moves where school_id = $1`, [schoolId]);
      await owner.query(`delete from holidays where school_id = $1`, [schoolId]);
      await owner.query(`delete from holiday_years where school_id = $1`, [schoolId]);
      await owner.query(`delete from audit_log where school_id = $1`, [schoolId]);
      await owner.query(`delete from memberships where school_id = $1`, [schoolId]);
      await owner.query(`delete from school_settings where school_id = $1`, [schoolId]);
      await owner.query(`delete from schools where id = $1`, [schoolId]);
      await owner.query(`delete from users where id = $1`, [userId]);
    }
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
