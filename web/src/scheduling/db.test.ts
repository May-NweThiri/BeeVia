import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { loadActorForTest } from "@/lib/saves";
import { pool } from "@/lib/db";
import {
  copyPublishedToDraft,
  publishVersion,
  savePlacement,
  SchedulingError,
} from "./db";

config({ path: "../.env" });
const owner = new Pool({ connectionString: process.env.DATABASE_OWNER_URL });

type SchoolBits = {
  id: string;
  adminId: string;
  otherAdminId: string;
  teacherId: string;
  roomId: string;
  slotId: string;
  courseId: string;
};

let nv: SchoolBits;
let hill: SchoolBits;

beforeAll(async () => {
  nv = await loadBits("new-vision", "user-nv-admin", "user-both", "Daw Hnin");
  hill = await loadBits("hill-school", "user-hill-admin", "user-both", "U Aung");
});

afterEach(async () => {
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

describe("savePlacement", () => {
  test("saves a placement, its sessions and an audit entry", async () => {
    const admin = await loadActorForTest(nv.adminId, nv.id);
    const draft = await copyPublishedToDraft(admin);
    const batchId = await openBatch(nv, "NV-SAVE", "2027-02-01", 2, 8);
    const saved = await savePlacement(admin, {
      versionId: draft.versionId,
      batchId,
      teacherId: nv.teacherId,
      roomId: nv.roomId,
      slotId: nv.slotId,
      weekdays: [1, 4],
    });
    expect(saved.dates).toHaveLength(2);
    const sessions = await owner.query(`select 1 from sessions where version_id = $1 and batch_id = $2`, [
      draft.versionId,
      batchId,
    ]);
    const audit = await owner.query(`select 1 from audit_log where school_id = $1 and subject = $2`, [
      nv.id,
      `placement ${batchId}`,
    ]);
    expect(sessions.rowCount).toBe(2);
    expect(audit.rowCount).toBeGreaterThan(0);
    await owner.query(`delete from sessions where batch_id = $1`, [batchId]);
    await owner.query(`delete from placements where batch_id = $1`, [batchId]);
    await owner.query(`delete from batches where id = $1`, [batchId]);
  });

  test("a Hill School admin cannot save a New Vision placement", async () => {
    const nvAdmin = await loadActorForTest(nv.adminId, nv.id);
    const hillAdmin = await loadActorForTest(hill.adminId, hill.id);
    const draft = await copyPublishedToDraft(nvAdmin);
    const batchId = await openBatch(nv, "NV-ISO", "2027-02-01", 1, 8);
    await expect(
      savePlacement(hillAdmin, {
        versionId: draft.versionId,
        batchId,
        teacherId: nv.teacherId,
        roomId: nv.roomId,
        slotId: nv.slotId,
        weekdays: [1],
      }),
    ).rejects.toBeInstanceOf(SchedulingError);
    await owner.query(`delete from batches where id = $1`, [batchId]);
  });
});

describe("publish and copy", () => {
  test("a school with no timetable cannot copy another school's classes", async () => {
    const schoolId = randomUUID();
    const userId = `user-draft-${Date.now()}`;
    await owner.query(
      `insert into schools (id, name, short_name, time_zone, region, status)
       values ($1, 'Draft School', $2, 'Asia/Yangon', 'MM', 'active')`,
      [schoolId, `draft-${Date.now()}`],
    );
    await owner.query(`insert into users (id, name, email) values ($1, 'Draft Admin', $2)`, [
      userId,
      `${userId}@example.test`,
    ]);
    await owner.query(`insert into memberships (school_id, user_id, role) values ($1, $2, 'admin')`, [schoolId, userId]);
    try {
      const admin = await loadActorForTest(userId, schoolId);
      const before = await owner.query<{ count: string }>(
        `select count(*)::text as count from placements where school_id = $1`,
        [nv.id],
      );
      await expect(copyPublishedToDraft(admin)).rejects.toBeInstanceOf(SchedulingError);
      const after = await owner.query<{ count: string }>(
        `select count(*)::text as count from placements where school_id = $1`,
        [nv.id],
      );
      expect(after.rows[0].count).toBe(before.rows[0].count);
      const drafts = await owner.query(`select 1 from timetable_versions where school_id = $1`, [schoolId]);
      expect(drafts.rowCount).toBe(0);
    } finally {
      await owner.query(`delete from memberships where school_id = $1`, [schoolId]);
      await owner.query(`delete from schools where id = $1`, [schoolId]);
      await owner.query(`delete from users where id = $1`, [userId]);
    }
  });

  test("copies the published timetable to a draft", async () => {
    const admin = await loadActorForTest(nv.adminId, nv.id);
    const draft = await copyPublishedToDraft(admin);
    const published = await owner.query<{ count: string }>(
      `select count(*)::text as count from sessions where school_id = $1 and version_id = (
         select id from timetable_versions where school_id = $1 and status = 'published'
       )`,
      [nv.id],
    );
    const copied = await owner.query<{ count: string }>(
      `select count(*)::text as count from sessions where version_id = $1`,
      [draft.versionId],
    );
    expect(copied.rows[0].count).toBe(published.rows[0].count);
  });

  test("refuses to publish a draft that still has a clash", async () => {
    const admin = await loadActorForTest(nv.adminId, nv.id);
    const draft = await copyPublishedToDraft(admin);
    await owner.query(
      `update sessions set date = '2027-04-12'
       where version_id = $1 and date = (
         select min(date) from sessions where version_id = $1
       )`,
      [draft.versionId],
    );
    await expect(publishVersion(admin, draft.versionId)).rejects.toBeInstanceOf(SchedulingError);
  });

  test("publishes a draft with no clash and archives the old version", async () => {
    const admin = await loadActorForTest(hill.adminId, hill.id);
    const before = await owner.query<{ id: string }>(
      `select id from timetable_versions where school_id = $1 and status = 'published'`,
      [hill.id],
    );
    const draft = await copyPublishedToDraft(admin);
    await publishVersion(admin, draft.versionId);
    const published = await owner.query<{ id: string }>(
      `select id from timetable_versions where school_id = $1 and status = 'published'`,
      [hill.id],
    );
    const archived = await owner.query(`select 1 from timetable_versions where id = $1 and status = 'archived'`, [
      before.rows[0].id,
    ]);
    expect(published.rows[0].id).toBe(draft.versionId);
    expect(archived.rowCount).toBe(1);
    await owner.query(`update timetable_versions set status = 'archived' where id = $1`, [draft.versionId]);
    await owner.query(`update timetable_versions set status = 'published', published_at = now() where id = $1`, [
      before.rows[0].id,
    ]);
    await owner.query(`delete from sessions where version_id = $1`, [draft.versionId]);
    await owner.query(`delete from placements where version_id = $1`, [draft.versionId]);
    await owner.query(`delete from timetable_versions where id = $1`, [draft.versionId]);
  });
});

describe("two saves at the same moment", () => {
  test("only one save wins the same slot", async () => {
    const first = await loadActorForTest(nv.adminId, nv.id);
    const second = await loadActorForTest(nv.otherAdminId, nv.id);
    const draft = await copyPublishedToDraft(first);
    const batchA = await openBatch(nv, "NV-RACE-A", "2027-02-01", 1, 8);
    const batchB = await openBatch(nv, "NV-RACE-B", "2027-02-01", 1, 8);
    const input = {
      versionId: draft.versionId,
      teacherId: nv.teacherId,
      roomId: nv.roomId,
      slotId: nv.slotId,
      weekdays: [1],
    };
    const results = await Promise.allSettled([
      savePlacement(first, { ...input, batchId: batchA }),
      savePlacement(second, { ...input, batchId: batchB }),
    ]);
    const won = results.filter((item) => item.status === "fulfilled");
    const lost = results.filter((item) => item.status === "rejected");
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect((lost[0] as PromiseRejectedResult).reason).toBeInstanceOf(SchedulingError);
    expect(String((lost[0] as PromiseRejectedResult).reason.message).length).toBeGreaterThan(0);
    await cleanupBatches([batchA, batchB]);
  });

  test("only one save wins when the hour limit has room for one more class", async () => {
    const first = await loadActorForTest(hill.adminId, hill.id);
    const second = await loadActorForTest(hill.otherAdminId, hill.id);
    const draft = await copyPublishedToDraft(first);
    await owner.query(`update teachers set weekly_hour_limit = 15 where id = $1`, [hill.teacherId]);
    await fillHillHours(draft.versionId, 14);
    const batchA = await openBatch(hill, "HILL-H-A", "2027-02-05", 1, 8);
    const batchB = await openBatch(hill, "HILL-H-B", "2027-02-05", 1, 8);
    const slots = await owner.query<{ id: string }>(
      `select id from time_slots where school_id = $1 and start_time in ('10:00', '11:00') order by start_time`,
      [hill.id],
    );
    const roomB = await owner.query<{ id: string }>(
      `select id from rooms where school_id = $1 and number = 2`,
      [hill.id],
    );
    const results = await Promise.allSettled([
      savePlacement(first, {
        versionId: draft.versionId,
        batchId: batchA,
        teacherId: hill.teacherId,
        roomId: hill.roomId,
        slotId: slots.rows[0].id,
        weekdays: [5],
      }),
      savePlacement(second, {
        versionId: draft.versionId,
        batchId: batchB,
        teacherId: hill.teacherId,
        roomId: roomB.rows[0].id,
        slotId: slots.rows[1].id,
        weekdays: [5],
      }),
    ]);
    const won = results.filter((item) => item.status === "fulfilled");
    const lost = results.filter((item) => item.status === "rejected");
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect((lost[0] as PromiseRejectedResult).reason).toBeInstanceOf(SchedulingError);
    await owner.query(`update teachers set weekly_hour_limit = 16 where id = $1`, [hill.teacherId]);
    const fill = await owner.query<{ id: string }>(`select id from batches where school_id = $1 and code like 'HILL-FILL-%'`, [
      hill.id,
    ]);
    await cleanupBatches([batchA, batchB, ...fill.rows.map((row) => row.id)]);
  });
});

async function loadBits(
  shortName: string,
  adminId: string,
  otherAdminId: string,
  teacherName: string,
): Promise<SchoolBits> {
  const school = await owner.query<{ id: string }>(`select id from schools where short_name = $1`, [shortName]);
  const teacher = await owner.query<{ id: string }>(`select id from teachers where school_id = $1 and name = $2`, [
    school.rows[0].id,
    teacherName,
  ]);
  const room = await owner.query<{ id: string }>(`select id from rooms where school_id = $1 order by number limit 1`, [
    school.rows[0].id,
  ]);
  const slot = await owner.query<{ id: string }>(
    `select id from time_slots where school_id = $1 order by sort_order limit 1`,
    [school.rows[0].id],
  );
  const course = await owner.query<{ id: string }>(
    `select b.course_id as id from batches b
     join teacher_courses tc on tc.school_id = b.school_id and tc.course_id = b.course_id
     where b.school_id = $1 and tc.teacher_id = $2 order by b.code limit 1`,
    [school.rows[0].id, teacher.rows[0].id],
  );
  return {
    id: school.rows[0].id,
    adminId,
    otherAdminId,
    teacherId: teacher.rows[0].id,
    roomId: room.rows[0].id,
    slotId: slot.rows[0].id,
    courseId: course.rows[0].id,
  };
}

async function openBatch(school: SchoolBits, code: string, startDate: string, total: number, students: number) {
  const id = randomUUID();
  await owner.query(
    `insert into batches (id, school_id, code, course_id, start_date, end_date, total_sessions, expected_students, minimum_students, status)
     values ($1, $2, $3, $4, $5, '2027-12-31', $6, $7, 4, 'planned')`,
    [id, school.id, `${code}-${id.slice(0, 8)}`, school.courseId, startDate, total, students],
  );
  return id;
}

async function fillHillHours(versionId: string, hours: number) {
  const batchId = await openBatch(hill, "HILL-FILL", "2027-02-01", hours, 8);
  const slots = await owner.query<{ id: string }>(
    `select id from time_slots where school_id = $1 order by sort_order`,
    [hill.id],
  );
  const rooms = await owner.query<{ id: string }>(`select id from rooms where school_id = $1 order by number`, [hill.id]);
  await owner.query(
    `insert into placements (school_id, version_id, batch_id, teacher_id, room_id, slot_id, weekdays)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [hill.id, versionId, batchId, hill.teacherId, rooms.rows[0].id, slots.rows[0].id, [1]],
  );
  const dates = ["2027-02-01", "2027-02-02", "2027-02-04"];
  for (let index = 0; index < hours; index += 1) {
    const friday = index >= 12;
    const date = friday ? "2027-02-05" : dates[Math.floor(index / 4)];
    const slotId = friday ? slots.rows[index === 12 ? 0 : 3].id : slots.rows[index % slots.rows.length].id;
    const roomId = rooms.rows[index % rooms.rows.length].id;
    await owner.query(
      `insert into sessions (school_id, version_id, batch_id, date, slot_id, teacher_id, room_id, status)
       values ($1, $2, $3, $4, $5, $6, $7, 'planned')`,
      [hill.id, versionId, batchId, date, slotId, hill.teacherId, roomId],
    );
  }
}

async function cleanupBatches(ids: string[]) {
  await owner.query(`delete from sessions where batch_id = any($1::uuid[])`, [ids]);
  await owner.query(`delete from placements where batch_id = any($1::uuid[])`, [ids]);
  await owner.query(`delete from batches where id = any($1::uuid[])`, [ids]);
}
