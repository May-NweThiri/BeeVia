import { config } from "dotenv";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { loadActorForTest } from "./saves";
import { pool } from "./db";
import { saveAvailability } from "./availability-save";
import { readLearnPage } from "./learn-read";
import { readTeachPage } from "./teach-read";
import { readTodayPage } from "./today-read";

config({ path: "../.env" });
const owner = new Pool({ connectionString: process.env.DATABASE_OWNER_URL });

type Ids = { nvId: string; hillId: string };
let ids: Ids;
let hninDays: number[] = [];

beforeAll(async () => {
  const schools = await owner.query<{ id: string; short_name: string }>(`select id, short_name from schools`);
  ids = {
    nvId: schools.rows.find((row) => row.short_name === "new-vision")!.id,
    hillId: schools.rows.find((row) => row.short_name === "hill-school")!.id,
  };
  const days = await owner.query<{ weekday: number }>(
    `select weekday from teacher_availability
     where teacher_id = (select id from teachers where school_id = $1 and name = 'Daw Hnin')
     order by weekday`,
    [ids.nvId],
  );
  hninDays = days.rows.map((row) => row.weekday);
});

afterEach(async () => {
  const teacher = await owner.query<{ id: string }>(
    `select id from teachers where school_id = $1 and name = 'Daw Hnin'`,
    [ids.nvId],
  );
  await owner.query(`delete from availability_requests where teacher_id = $1`, [teacher.rows[0].id]);
  await owner.query(`delete from teacher_availability where teacher_id = $1`, [teacher.rows[0].id]);
  for (const day of hninDays) {
    await owner.query(
      `insert into teacher_availability (school_id, teacher_id, weekday) values ($1, $2, $3)`,
      [ids.nvId, teacher.rows[0].id, day],
    );
  }
});

afterAll(async () => {
  await pool.end();
  await owner.end();
});

describe("teach and learn pages", () => {
  test("a teacher sees only their own classes", async () => {
    const hnin = await loadActorForTest("user-nv-hnin", ids.nvId);
    const thet = await loadActorForTest("user-nv-thet", ids.nvId);
    const hninPage = await readTeachPage(hnin as typeof hnin & { schoolId: string }, { today: "2027-01-11" });
    const thetPage = await readTeachPage(thet as typeof thet & { schoolId: string }, { today: "2027-01-11" });
    expect(hninPage?.greeting).toBe("Hello, Daw Hnin");
    expect(hninPage?.todayClasses.every((item) => item.course === "Architecture Drawing")).toBe(true);
    expect(hninPage?.todayClasses.length).toBeGreaterThan(0);
    expect(thetPage?.todayClasses.every((item) => item.course !== "Architecture Drawing")).toBe(true);
    expect(thetPage?.week.flatMap((day) => day.classes).every((item) => item.course === "Portfolio")).toBe(true);
  });

  test("a student sees only their own batch", async () => {
    const student = await loadActorForTest("user-nv-student", ids.nvId);
    const page = await readLearnPage(student as typeof student & { schoolId: string }, { today: "2027-01-11" });
    expect(page.greeting).toBe("Hello, Mya Mya");
    expect(page.batchCode).toBe("AD-A");
    expect(page.nextClass?.course).toBe("Architecture Drawing");
    expect(page.nextClass?.teacher).toBe("Daw Hnin");
    const courses = page.coming.filter((row) => row.kind === "class").map((row) => row.item.course);
    expect(courses.every((course) => course === "Architecture Drawing")).toBe(true);
    expect(page.coming.some((row) => row.kind === "class" && row.item.course === "Software")).toBe(false);
    expect(JSON.stringify(page)).not.toContain("mya@example.test");
    expect(JSON.stringify(page)).not.toContain("hnin@example.test");
  });

  test("removing a day with classes creates a request and moves nothing", async () => {
    const teacher = await loadActorForTest("user-nv-hnin", ids.nvId);
    const before = await owner.query<{ id: string; date: string; teacher_id: string }>(
      `select id, date::text, teacher_id from sessions
       where teacher_id = (select id from teachers where school_id = $1 and name = 'Daw Hnin')
       order by id`,
      [ids.nvId],
    );
    const result = await saveAvailability(teacher, [2, 4, 5]);
    expect(result.request).toBe(true);
    const after = await owner.query<{ id: string; date: string; teacher_id: string }>(
      `select id, date::text, teacher_id from sessions
       where teacher_id = (select id from teachers where school_id = $1 and name = 'Daw Hnin')
       order by id`,
      [ids.nvId],
    );
    expect(after.rows).toEqual(before.rows);
    const days = await owner.query<{ weekday: number }>(
      `select weekday from teacher_availability
       where teacher_id = (select id from teachers where school_id = $1 and name = 'Daw Hnin')
       order by weekday`,
      [ids.nvId],
    );
    expect(days.rows.map((row) => row.weekday)).toEqual([1, 2, 4, 5]);
    const request = await owner.query(`select requested_weekdays from availability_requests where school_id = $1`, [
      ids.nvId,
    ]);
    expect(request.rows[0].requested_weekdays).toEqual([2, 4, 5]);
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const today = await readTodayPage(admin as typeof admin & { schoolId: string }, { today: "2027-01-11", hour: 9 });
    expect(today.requests[0]?.sentence).toContain("Daw Hnin asked to stop teaching on Monday.");
    expect(today.requests[0]?.classes.length).toBeGreaterThan(0);
  });

  test("a Hill School admin does not see a New Vision availability request", async () => {
    const teacher = await loadActorForTest("user-nv-hnin", ids.nvId);
    await saveAvailability(teacher, [2, 4, 5]);
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const page = await readTodayPage(hill as typeof hill & { schoolId: string }, { today: "2027-01-11", hour: 9 });
    expect(page.requests).toEqual([]);
    const student = await loadActorForTest("user-nv-student", ids.nvId);
    const learn = await readLearnPage(student as typeof student & { schoolId: string }, { today: "2027-01-11" });
    expect(learn.coming.some((row) => row.kind === "class" && row.item.room.startsWith("Hill"))).toBe(false);
  });
});
