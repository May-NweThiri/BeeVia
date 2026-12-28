import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { loadActorForTest } from "./saves";
import { pool } from "./db";
import { BuildError, createBuildBatch, duplicateBatch, readBuildChoices, saveBuildClass } from "./build-timetable";
import { readTimetablePage } from "./timetable-read";
import { weekStart } from "@/scheduling/dates";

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
  await owner.query(`delete from sessions where batch_id in (select id from batches where code like 'BT-%')`);
  await owner.query(`delete from placements where batch_id in (select id from batches where code like 'BT-%')`);
  await owner.query(`delete from batches where code like 'BT-%'`);
  await owner.query(`delete from sessions where version_id in (select id from timetable_versions where status = 'draft')`);
  await owner.query(`delete from placements where version_id in (select id from timetable_versions where status = 'draft')`);
  await owner.query(`delete from timetable_versions where status = 'draft'`);
});

afterAll(async () => {
  await pool.end();
  await owner.end();
});

async function softwareCourse() {
  const course = await owner.query<{ id: string }>(`select id from courses where school_id = $1 and name = 'Software'`, [ids.nvId]);
  return course.rows[0].id;
}

async function openBatch(code: string, startDate: string) {
  const id = randomUUID();
  await owner.query(
    `insert into batches (id, school_id, code, course_id, start_date, end_date, total_sessions, expected_students, minimum_students, status)
     values ($1, $2, $3, $4, $5, '2027-12-31', 2, 8, 4, 'planned')`,
    [id, ids.nvId, code, await softwareCourse(), startDate],
  );
  return id;
}

describe("build timetable", () => {
  test("a published class blocks that room and teacher for the next class", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const published = await owner.query<{ id: string }>(
      `select id from timetable_versions where school_id = $1 and status = 'published'`,
      [ids.nvId],
    );
    const taken = await owner.query<{ room_id: string; teacher_id: string; slot_id: string; date: string; weekday: number }>(
      `select s.room_id, s.teacher_id, s.slot_id, s.date::text,
              extract(isodow from s.date)::int as weekday
       from sessions s
       join batches b on b.id = s.batch_id
       join courses c on c.id = b.course_id
       where s.version_id = $1 and s.status = 'planned' and c.name = 'Software'
       order by s.date
       limit 1`,
      [published.rows[0].id],
    );
    const batchId = await openBatch("BT-NEXT", taken.rows[0].date);
    const choices = await readBuildChoices(admin, {
      courseId: await softwareCourse(),
      batchId,
      startDate: taken.rows[0].date,
      endDate: taken.rows[0].date,
      weekdays: [taken.rows[0].weekday],
      slotId: taken.rows[0].slot_id,
      version: "published",
    });
    expect(choices.rooms.some((room) => room.id === taken.rows[0].room_id)).toBe(false);
    expect(choices.teachers.some((teacher) => teacher.id === taken.rows[0].teacher_id)).toBe(false);
  });

  test("a batch that already started cannot be duplicated", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const batchId = await openBatch("BT-PAST", "2026-01-05");
    await expect(duplicateBatch(admin, batchId)).rejects.toBeInstanceOf(BuildError);
    const copies = await owner.query(`select 1 from batches where school_id = $1 and code like 'BT-PAST%'`, [ids.nvId]);
    expect(copies.rowCount).toBe(1);
  });

  test("a published class can be edited", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const published = await owner.query<{ id: string }>(
      `select id from timetable_versions where school_id = $1 and status = 'published'`,
      [ids.nvId],
    );
    const current = await owner.query<{
      batch_id: string;
      course_id: string;
      teacher_id: string;
      room_id: string;
      slot_id: string;
      weekdays: number[];
      start_date: string;
      last_date: string;
    }>(
      `select p.batch_id, b.course_id, p.teacher_id, p.room_id, p.slot_id, p.weekdays, b.start_date::text,
              (select max(s.date)::text from sessions s where s.version_id = p.version_id and s.batch_id = p.batch_id and s.status = 'planned') as last_date
       from placements p
       join batches b on b.id = p.batch_id
       where p.version_id = $1 and p.teacher_id is not null
       limit 1`,
      [published.rows[0].id],
    );
    const row = current.rows[0];
    const choices = await readBuildChoices(admin, {
      courseId: row.course_id,
      batchId: row.batch_id,
      startDate: row.start_date,
      endDate: row.last_date,
      weekdays: row.weekdays,
      slotId: row.slot_id,
      version: "published",
    });
    const nextRoom = choices.rooms.find((room) => room.id !== row.room_id) ?? choices.rooms.find((room) => room.id === row.room_id);
    expect(nextRoom).toBeTruthy();
    await saveBuildClass(admin, {
      courseId: row.course_id,
      batchId: row.batch_id,
      startDate: row.start_date,
      endDate: row.last_date,
      weekdays: row.weekdays,
      slotId: row.slot_id,
      roomId: nextRoom!.id,
      teacherId: row.teacher_id,
      version: "published",
    });
    const moved = await owner.query<{ room_id: string }>(
      `select room_id from placements where version_id = $1 and batch_id = $2`,
      [published.rows[0].id, row.batch_id],
    );
    expect(moved.rows[0].room_id).toBe(nextRoom!.id);
    await saveBuildClass(admin, {
      courseId: row.course_id,
      batchId: row.batch_id,
      startDate: row.start_date,
      endDate: row.last_date,
      weekdays: row.weekdays,
      slotId: row.slot_id,
      roomId: row.room_id,
      teacherId: row.teacher_id,
      version: "published",
    });
  });

  test("a new batch can be created, then rooms and teachers appear", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const course = await owner.query<{ id: string }>(
      `select id from courses where school_id = $1 and name = 'Intensive Architecture'`,
      [ids.nvId],
    );
    const created = await createBuildBatch(admin, {
      courseId: course.rows[0].id,
      code: "BT-IA",
      expectedStudents: "8",
      startDate: "2027-01-04",
    });
    const slot = await owner.query<{ id: string }>(
      `select id from time_slots where school_id = $1 and start_time::text like '15:00%' limit 1`,
      [ids.nvId],
    );
    const choices = await readBuildChoices(admin, {
      courseId: course.rows[0].id,
      batchId: created.id,
      startDate: "2027-01-04",
      endDate: "2027-01-29",
      weekdays: [1, 4],
      slotId: slot.rows[0].id,
      version: "published",
    });
    expect(choices.rooms.length).toBeGreaterThan(0);
    expect(choices.teachers.some((teacher) => teacher.name === "Daw Hnin")).toBe(true);
  });

  test("a saved class appears on the draft timetable", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const courseId = await softwareCourse();
    const batchId = await openBatch("BT-SHOW", "2027-01-04");
    const slot = await owner.query<{ id: string }>(
      `select id from time_slots where school_id = $1 and start_time::text like '15:00%' limit 1`,
      [ids.nvId],
    );
    const choices = await readBuildChoices(admin, {
      courseId,
      batchId,
      startDate: "2027-01-04",
      endDate: "2027-01-29",
      weekdays: [1, 5],
      slotId: slot.rows[0].id,
      version: "draft",
    });
    expect(choices.rooms.length).toBeGreaterThan(0);
    expect(choices.teachers.length).toBeGreaterThan(0);
    const saved = await saveBuildClass(admin, {
      courseId,
      batchId,
      startDate: "2027-01-04",
      endDate: "2027-01-29",
      weekdays: [1, 5],
      slotId: slot.rows[0].id,
      roomId: choices.rooms[0].id,
      teacherId: choices.teachers[0].id,
      version: "draft",
    });
    const page = await readTimetablePage(admin as typeof admin & { schoolId: string }, {
      week: weekStart(saved.dates[0]),
      room: choices.rooms[0].id,
      version: "draft",
      day: saved.dates[0],
      today: "2026-12-27",
    });
    const day = page.days.find((item) => item.date === saved.dates[0])!;
    expect(day.cells.some((cell) => cell.kind === "class" && cell.session.batchCode === "BT-SHOW")).toBe(true);
  });

  test("Hill School cannot build or duplicate a New Vision batch", async () => {
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const nvBatch = await owner.query<{ id: string; course_id: string }>(
      `select id, course_id from batches where school_id = $1 and code = 'SW-OPEN'`,
      [ids.nvId],
    );
    await expect(duplicateBatch(hill, nvBatch.rows[0].id)).rejects.toBeInstanceOf(BuildError);
    await expect(
      saveBuildClass(hill, {
        courseId: nvBatch.rows[0].course_id,
        batchId: nvBatch.rows[0].id,
        startDate: "2027-01-04",
        endDate: "2027-01-29",
        weekdays: [1, 5],
        slotId: "missing",
        roomId: "missing",
        teacherId: "missing",
        version: "draft",
      }),
    ).rejects.toBeInstanceOf(BuildError);
    await expect(
      createBuildBatch(hill, {
        courseId: nvBatch.rows[0].course_id,
        code: "BT-HILL",
        expectedStudents: "8",
        startDate: "2027-01-04",
      }),
    ).rejects.toBeInstanceOf(BuildError);
  });
});
