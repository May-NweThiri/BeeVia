import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { addClass, AddClassError, deleteClass, listDraftClasses, readDraftClass } from "./add-class";
import { daysPhrase } from "./add-class-days";
import { pool } from "./db";
import { listCourses, listRooms } from "./setup-read";
import { loadActorForTest } from "./saves";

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
  await owner.query(`delete from sessions where batch_id in (select id from batches where code like 'AC-%')`);
  await owner.query(`delete from placements where batch_id in (select id from batches where code like 'AC-%')`);
  await owner.query(`delete from batches where code like 'AC-%'`);
  await owner.query(
    `delete from sessions where version_id in (select id from timetable_versions where status = 'draft')`,
  );
  await owner.query(
    `delete from placements where version_id in (select id from timetable_versions where status = 'draft')`,
  );
  await owner.query(`delete from timetable_versions where status = 'draft'`);
});

afterAll(async () => {
  await pool.end();
  await owner.end();
});

describe("combined days", () => {
  test("two or three days read as a plain list", () => {
    expect(daysPhrase([1, 2])).toBe("Monday and Tuesday");
    expect(daysPhrase([1, 2, 5])).toBe("Monday, Tuesday and Friday");
  });
});

describe("add class", () => {
  test("saves a class with combined days onto a draft", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const bits = await softwareBits();
    const saved = await addClass(admin, {
      courseId: bits.courseId,
      batchId: "",
      newBatchCode: `AC-${randomUUID().slice(0, 8)}`,
      startDate: "2027-02-01",
      endDate: "2027-02-26",
      expectedStudents: "8",
      teacherId: bits.teacherId,
      roomId: bits.roomId,
      slotId: bits.slotId,
      weekdays: [1, 5],
    });
    expect(saved.dates.length).toBeGreaterThan(0);
    expect(saved.sentence).toContain("Monday and Friday");
    const placement = await owner.query<{ weekdays: number[] }>(
      `select weekdays from placements where version_id = $1 and batch_id = $2`,
      [saved.versionId, saved.batchId],
    );
    expect(placement.rows[0].weekdays).toEqual([1, 5]);
    const listed = await listDraftClasses(admin);
    expect(listed.some((item) => item.batchId === saved.batchId)).toBe(true);
  });

  test("edits and deletes a class the admin added", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const bits = await softwareBits();
    const saved = await addClass(admin, {
      courseId: bits.courseId,
      batchId: "",
      newBatchCode: `AC-${randomUUID().slice(0, 8)}`,
      startDate: "2027-02-01",
      endDate: "2027-02-26",
      expectedStudents: "8",
      teacherId: bits.teacherId,
      roomId: bits.roomId,
      slotId: bits.slotId,
      weekdays: [1, 5],
    });
    const edited = await addClass(admin, {
      courseId: bits.courseId,
      batchId: saved.batchId,
      newBatchCode: "",
      startDate: "",
      endDate: "",
      expectedStudents: "",
      teacherId: bits.teacherId,
      roomId: bits.roomId,
      slotId: bits.slotId,
      weekdays: [1, 2],
    });
    expect(edited.sentence).toContain("Monday and Tuesday");
    await deleteClass(admin, saved.batchId);
    expect(await readDraftClass(admin, saved.batchId)).toBeNull();
  });

  test("the end date sets how many classes there are", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const bits = await softwareBits();
    const saved = await addClass(admin, {
      courseId: bits.courseId,
      batchId: "",
      newBatchCode: `AC-${randomUUID().slice(0, 8)}`,
      startDate: "2027-02-01",
      endDate: "2027-02-12",
      expectedStudents: "8",
      teacherId: bits.teacherId,
      roomId: bits.roomId,
      slotId: bits.slotId,
      weekdays: [1, 5],
    });
    expect(saved.dates).toEqual(["2027-02-01", "2027-02-05", "2027-02-08", "2027-02-12"]);
    await expect(
      addClass(admin, {
        courseId: bits.courseId,
        batchId: "",
        newBatchCode: `AC-${randomUUID().slice(0, 8)}`,
        startDate: "2027-02-01",
        endDate: "",
        expectedStudents: "8",
        teacherId: bits.teacherId,
        roomId: bits.roomId,
        slotId: bits.slotId,
        weekdays: [1, 5],
      }),
    ).rejects.toBeInstanceOf(AddClassError);
  });

  test("does not keep a new batch when the room is too small", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const bits = await softwareBits();
    const small = await owner.query<{ id: string }>(
      `select id from rooms where school_id = $1 and name = 'Room 6'`,
      [ids.nvId],
    );
    const code = `AC-${randomUUID().slice(0, 8)}`;
    await expect(
      addClass(admin, {
        courseId: bits.courseId,
        batchId: "",
        newBatchCode: code,
        startDate: "2027-02-01",
        endDate: "2027-02-26",
        expectedStudents: "8",
        teacherId: bits.teacherId,
        roomId: small.rows[0].id,
        slotId: bits.slotId,
        weekdays: [1, 5],
      }),
    ).rejects.toBeInstanceOf(AddClassError);
    const leftover = await owner.query(`select 1 from batches where code = $1`, [code]);
    expect(leftover.rowCount).toBe(0);
  });

  test("asks for the course number of days", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const bits = await softwareBits();
    await expect(
      addClass(admin, {
        courseId: bits.courseId,
        batchId: "",
        newBatchCode: `AC-${randomUUID().slice(0, 8)}`,
        startDate: "2027-02-01",
        endDate: "2027-02-26",
        expectedStudents: "8",
        teacherId: bits.teacherId,
        roomId: bits.roomId,
        slotId: bits.slotId,
        weekdays: [1, 2, 5],
      }),
    ).rejects.toBeInstanceOf(AddClassError);
  });

  test("a Hill School admin cannot add a New Vision class", async () => {
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const bits = await softwareBits();
    await expect(
      addClass(hill, {
        courseId: bits.courseId,
        batchId: "",
        newBatchCode: `AC-${randomUUID().slice(0, 8)}`,
        startDate: "2027-02-01",
        endDate: "2027-02-26",
        expectedStudents: "8",
        teacherId: bits.teacherId,
        roomId: bits.roomId,
        slotId: bits.slotId,
        weekdays: [1, 5],
      }),
    ).rejects.toBeInstanceOf(AddClassError);
    const courses = await listCourses(hill);
    const rooms = await listRooms(hill);
    expect(courses.every((course) => course.name !== "Software")).toBe(true);
    expect(rooms.every((room) => room.name !== "Room 1")).toBe(true);
    const leftover = await owner.query(`select 1 from batches where school_id = $1 and code like 'AC-%'`, [ids.nvId]);
    expect(leftover.rowCount).toBe(0);
  });

  test("a Hill School admin cannot edit or delete a New Vision class", async () => {
    const nv = await loadActorForTest("user-nv-admin", ids.nvId);
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const bits = await softwareBits();
    const saved = await addClass(nv, {
      courseId: bits.courseId,
      batchId: "",
      newBatchCode: `AC-${randomUUID().slice(0, 8)}`,
      startDate: "2027-02-01",
      endDate: "2027-02-26",
      expectedStudents: "8",
      teacherId: bits.teacherId,
      roomId: bits.roomId,
      slotId: bits.slotId,
      weekdays: [1, 5],
    });
    expect(await readDraftClass(hill, saved.batchId)).toBeNull();
    await expect(
      addClass(hill, {
        courseId: bits.courseId,
        batchId: saved.batchId,
        newBatchCode: "",
        startDate: "",
        endDate: "",
        expectedStudents: "",
        teacherId: bits.teacherId,
        roomId: bits.roomId,
        slotId: bits.slotId,
        weekdays: [1, 2],
      }),
    ).rejects.toBeInstanceOf(AddClassError);
    await expect(deleteClass(hill, saved.batchId)).rejects.toBeInstanceOf(AddClassError);
    expect(await readDraftClass(nv, saved.batchId)).not.toBeNull();
  });
});

async function softwareBits() {
  const course = await owner.query<{ id: string }>(
    `select id from courses where school_id = $1 and name = 'Software'`,
    [ids.nvId],
  );
  const teacher = await owner.query<{ id: string }>(
    `select id from teachers where school_id = $1 and name = 'Ma Su'`,
    [ids.nvId],
  );
  const rooms = await owner.query<{ id: string }>(`select id from rooms where school_id = $1 order by number`, [ids.nvId]);
  const slots = await owner.query<{ id: string }>(
    `select id from time_slots where school_id = $1 and is_evening = false order by sort_order`,
    [ids.nvId],
  );
  const dates = ["2027-02-01", "2027-02-02", "2027-02-05", "2027-02-08", "2027-02-09", "2027-02-12"];
  for (const room of rooms.rows) {
    for (const slot of slots.rows) {
      const busy = await owner.query(
        `select 1 from sessions s
         join timetable_versions v on v.id = s.version_id
         where s.school_id = $1 and v.status = 'published' and s.status = 'planned'
           and s.date = any($2::date[]) and s.slot_id = $3
           and (s.teacher_id = $4 or s.room_id = $5)
         limit 1`,
        [ids.nvId, dates, slot.id, teacher.rows[0].id, room.id],
      );
      if (!busy.rowCount) {
        return {
          courseId: course.rows[0].id,
          teacherId: teacher.rows[0].id,
          roomId: room.id,
          slotId: slot.id,
        };
      }
    }
  }
  throw new Error("No free Software place for the add class test.");
}
