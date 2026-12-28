import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { loadActorForTest } from "./saves";
import { pool } from "./db";
import { clockInZone } from "./holiday-dates";
import { greetingFor, pickAttention } from "./today";
import { readTodayPage } from "./today-read";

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

afterEach(async () => {
  await owner.query(`delete from sessions where batch_id in (select id from batches where code like 'TD-%')`);
  await owner.query(`delete from placements where batch_id in (select id from batches where code like 'TD-%')`);
  await owner.query(`delete from batches where code like 'TD-%'`);
  await owner.query(
    `update holiday_years set confirmed_at = now() where school_id = $1 and year = 2027`,
    [ids.nvId],
  );
  await owner.query(`delete from holiday_years where school_id = $1 and year = 2028`, [ids.nvId]);
});

afterAll(async () => {
  await pool.end();
  await owner.end();
});

describe("today page", () => {
  test("a normal day lists the published classes", async () => {
    const admin = await nvAdmin();
    const page = await readTodayPage(admin, { today: "2027-01-12", hour: 9 });
    expect(page.greeting).toBe("Good morning, Nilar");
    expect(page.dateLine).toBe("Tuesday 12 January. 7 classes today.");
    expect(page.closedNote).toBeNull();
    const nine = page.slots.find((slot) => slot.start === "09:00");
    expect(nine?.classes.some((item) => item.course === "Architecture Drawing" && item.room === "Room 1" && item.teacher === "Daw Hnin")).toBe(
      true,
    );
    expect(page.slots.find((slot) => slot.start === "15:00")?.classes.some((item) => item.course === "Model Making")).toBe(true);
    expect(page.holiday?.sentence).toBe("Next long holiday. Thingyan, 10 to 18 April. No classes on these days.");
  });

  test("a closed weekday says so and shows the next teaching day", async () => {
    const admin = await nvAdmin();
    const page = await readTodayPage(admin, { today: "2027-01-13", hour: 14 });
    expect(page.greeting).toBe("Good afternoon, Nilar");
    expect(page.dateLine).toContain("The school is closed today.");
    expect(page.dateLine).toContain("Next teaching day is Thursday 14 January.");
    expect(page.teachingDay).toBe("2027-01-14");
    expect(page.slots.some((slot) => slot.classes.length > 0)).toBe(true);
  });

  test("a holiday says so and shows the next teaching day", async () => {
    const admin = await nvAdmin();
    const page = await readTodayPage(admin, { today: "2027-04-12", hour: 19 });
    expect(page.greeting).toBe("Good evening, Nilar");
    expect(page.dateLine).toContain("Today is Thingyan.");
    expect(page.dateLine).toContain("Next teaching day is Monday 19 April.");
    expect(page.teachingDay).toBe("2027-04-19");
  });

  test("the yellow card shows a class with no teacher or room", async () => {
    const admin = await nvAdmin();
    await missingClass("TD-MISS", "2027-01-12");
    const page = await readTodayPage(admin, { today: "2027-01-12", hour: 9 });
    expect(page.attention.kind).toBe("missing");
    expect(page.attention.sentence).toBe(
      "One class needs a place. Software, Tuesday at 15:00. It has no teacher or room yet.",
    );
    if (page.attention.kind !== "clear") {
      expect(page.attention.button).toBe("Find who is free");
      expect(page.attention.href).toContain("/find-free?");
      expect(page.attention.href).toContain("date=2027-01-12");
      expect(page.attention.href).toContain("session=");
    }
  });

  test("the yellow card shows unconfirmed holidays", async () => {
    const admin = await nvAdmin();
    await owner.query(`update holiday_years set confirmed_at = null where school_id = $1 and year = 2027`, [ids.nvId]);
    const page = await readTodayPage(admin, { today: "2027-01-12", hour: 9 });
    expect(page.attention.kind).toBe("holidays");
    expect(page.attention.sentence).toBe("The 2027 holidays are not confirmed.");
    if (page.attention.kind !== "clear") expect(page.attention.href).toContain("/holidays?year=2027");
  });

  test("the yellow card shows a batch that starts soon with no place", async () => {
    const admin = await nvAdmin();
    await owner.query(
      `insert into holiday_years (school_id, region, year, confirmed_at, confirmed_by)
       values ($1, 'MM', 2028, now(), 'user-nv-admin')`,
      [ids.nvId],
    );
    await openBatch("TD-SOON", "2027-01-18");
    const page = await readTodayPage(admin, { today: "2027-01-12", hour: 9 });
    expect(page.attention.kind).toBe("batch");
    expect(page.attention.sentence).toBe("Software starts on 18 January and has no place yet.");
    if (page.attention.kind !== "clear") {
      expect(page.attention.href).toContain("batch=");
      expect(page.attention.button).toBe("Find who is free");
    }
  });

  test("nothing to fix shows a white card", async () => {
    const admin = await nvAdmin();
    await owner.query(
      `insert into holiday_years (school_id, region, year, confirmed_at, confirmed_by)
       values ($1, 'MM', 2028, now(), 'user-nv-admin')`,
      [ids.nvId],
    );
    const page = await readTodayPage(admin, { today: "2027-06-01", hour: 9 });
    expect(page.attention).toEqual({ kind: "clear", sentence: "Everything has a place." });
  });

  test("today follows the school time zone when UTC is still the day before", async () => {
    const now = new Date("2027-01-11T18:00:00Z");
    expect(clockInZone("UTC", now).date).toBe("2027-01-11");
    expect(clockInZone("Asia/Yangon", now)).toEqual({ date: "2027-01-12", hour: 0 });
    const admin = await nvAdmin();
    const page = await readTodayPage(admin, { now });
    expect(page.today).toBe("2027-01-12");
    expect(page.dateLine).toContain("Tuesday 12 January.");
    expect(page.slots.find((slot) => slot.start === "11:00")?.classes.some((item) => item.course === "Software")).toBe(true);
  });

  test("a Hill School admin does not see New Vision classes", async () => {
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const page = await readTodayPage(hill as typeof hill & { schoolId: string }, { today: "2027-01-12", hour: 9 });
    const courses = page.slots.flatMap((slot) => slot.classes.map((item) => item.course));
    expect(courses.every((course) => course !== "Software" && course !== "Architecture Drawing")).toBe(true);
    expect(page.greeting).toBe("Good morning, Aung");
  });

  test("more than one missing class adds a link to the rest", () => {
    const card = pickAttention({
      missing: [
        missing("1", "Software"),
        missing("2", "Portfolio"),
        missing("3", "Model Making"),
        missing("4", "Junior Drawing"),
      ],
      unconfirmedYears: [],
      batches: [],
      today: "2027-01-12",
      roomId: "room",
    });
    expect(card.kind).toBe("missing");
    if (card.kind !== "clear") expect(card.more).toBe("and 3 more");
  });

  test("greetings change through the day", () => {
    expect(greetingFor(8, "May Thu")).toBe("Good morning, May");
    expect(greetingFor(13, "May Thu")).toBe("Good afternoon, May");
    expect(greetingFor(18, "May Thu")).toBe("Good evening, May");
  });
});

async function nvAdmin() {
  const admin = await loadActorForTest("user-nv-admin", ids.nvId);
  return admin as typeof admin & { schoolId: string };
}

async function openBatch(code: string, startDate: string) {
  const id = randomUUID();
  const course = await owner.query<{ id: string }>(
    `select id from courses where school_id = $1 and name = 'Software'`,
    [ids.nvId],
  );
  await owner.query(
    `insert into batches (id, school_id, code, course_id, start_date, end_date, total_sessions, expected_students, minimum_students, status)
     values ($1, $2, $3, $4, $5, '2027-12-31', 10, 8, 4, 'planned')`,
    [id, ids.nvId, `${code}-${id.slice(0, 8)}`, course.rows[0].id, startDate],
  );
  return id;
}

async function missingClass(code: string, date: string) {
  const batchId = await openBatch(code, date);
  const version = await owner.query<{ id: string }>(
    `select id from timetable_versions where school_id = $1 and status = 'published'`,
    [ids.nvId],
  );
  const slot = await owner.query<{ id: string }>(
    `select id from time_slots where school_id = $1 and start_time = '15:00'`,
    [ids.nvId],
  );
  await owner.query(
    `insert into sessions (school_id, version_id, batch_id, date, slot_id, teacher_id, room_id, status)
     values ($1, $2, $3, $4, $5, null, null, 'planned')`,
    [ids.nvId, version.rows[0].id, batchId, date, slot.rows[0].id],
  );
}

function missing(id: string, course: string) {
  return {
    id,
    batchId: id,
    course,
    background: "#E9E3FB",
    text: "#432F80",
    room: null,
    teacher: null,
    slotId: "slot",
    date: "2027-01-12",
    start: "15:00",
  };
}
