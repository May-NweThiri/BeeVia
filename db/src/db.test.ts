import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { Pool } from "pg";

config({ path: "../.env" });

const owner = new Pool({ connectionString: process.env.DATABASE_OWNER_URL });
const app = new Pool({ connectionString: process.env.DATABASE_URL });

type Ids = {
  nvId: string;
  hillId: string;
  nvVersion: string;
  hillVersion: string;
  nvBatch: string;
  nvSlot: string;
  nvTeacher: string;
  nvRoom: string;
  hillTeacher: string;
  hillRoom: string;
  sampleDate: string;
};

let ids: Ids;

async function schoolIds() {
  const schools = await owner.query<{ id: string; short_name: string }>(
    "select id, short_name from schools",
  );
  const nvId = schools.rows.find((row) => row.short_name === "new-vision")!.id;
  const hillId = schools.rows.find((row) => row.short_name === "hill-school")!.id;
  const nvVersion = (
    await owner.query<{ id: string }>(
      "select id from timetable_versions where school_id = $1 and status = 'published'",
      [nvId],
    )
  ).rows[0].id;
  const hillVersion = (
    await owner.query<{ id: string }>(
      "select id from timetable_versions where school_id = $1 and status = 'published'",
      [hillId],
    )
  ).rows[0].id;
  const sample = (
    await owner.query<{
      batch_id: string;
      slot_id: string;
      teacher_id: string;
      room_id: string;
      date: string;
    }>(
      `select batch_id, slot_id, teacher_id, room_id, date::text as date
       from sessions where school_id = $1 and status = 'planned' limit 1`,
      [nvId],
    )
  ).rows[0];
  const hillTeacher = (
    await owner.query<{ id: string }>("select id from teachers where school_id = $1 limit 1", [hillId])
  ).rows[0].id;
  const hillRoom = (
    await owner.query<{ id: string }>("select id from rooms where school_id = $1 limit 1", [hillId])
  ).rows[0].id;

  ids = {
    nvId,
    hillId,
    nvVersion,
    hillVersion,
    nvBatch: sample.batch_id,
    nvSlot: sample.slot_id,
    nvTeacher: sample.teacher_id,
    nvRoom: sample.room_id,
    hillTeacher,
    hillRoom,
    sampleDate: sample.date,
  };
}

async function asSchool<T>(schoolId: string | null, work: (query: Pool["query"]) => Promise<T>) {
  const client = await app.connect();
  try {
    await client.query("begin");
    if (schoolId) {
      await client.query("select set_config('app.current_school_id', $1, true)", [schoolId]);
    }
    const result = await work(client.query.bind(client));
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

beforeAll(async () => {
  await schoolIds();
});

afterAll(async () => {
  await owner.end();
  await app.end();
});

describe("session clashes", () => {
  test("a second planned session for the same teacher, date and slot fails", async () => {
    await expect(
      owner.query(
        `insert into sessions (school_id, version_id, batch_id, date, slot_id, teacher_id, room_id, status)
         values ($1, $2, $3, $4, $5, $6, $7, 'planned')`,
        [ids.nvId, ids.nvVersion, ids.nvBatch, ids.sampleDate, ids.nvSlot, ids.nvTeacher, ids.nvRoom],
      ),
    ).rejects.toThrow();
  });

  test("a second planned session for the same room, date and slot fails", async () => {
    const otherTeacher = (
      await owner.query<{ id: string }>(
        "select id from teachers where school_id = $1 and id <> $2 limit 1",
        [ids.nvId, ids.nvTeacher],
      )
    ).rows[0].id;
    await expect(
      owner.query(
        `insert into sessions (school_id, version_id, batch_id, date, slot_id, teacher_id, room_id, status)
         values ($1, $2, $3, $4, $5, $6, $7, 'planned')`,
        [ids.nvId, ids.nvVersion, ids.nvBatch, ids.sampleDate, ids.nvSlot, otherTeacher, ids.nvRoom],
      ),
    ).rejects.toThrow();
  });

  test("the same teacher, date and slot in another version is allowed", async () => {
    const draft = await owner.query<{ id: string }>(
      `insert into timetable_versions (school_id, name, status, created_by)
       values ($1, 'Draft clash check', 'draft', 'user-nv-admin') returning id`,
      [ids.nvId],
    );
    await owner.query(
      `insert into sessions (school_id, version_id, batch_id, date, slot_id, teacher_id, room_id, status)
       values ($1, $2, $3, $4, $5, $6, $7, 'planned')`,
      [ids.nvId, draft.rows[0].id, ids.nvBatch, ids.sampleDate, ids.nvSlot, ids.nvTeacher, ids.nvRoom],
    );
    await owner.query("delete from sessions where version_id = $1", [draft.rows[0].id]);
    await owner.query("delete from timetable_versions where id = $1", [draft.rows[0].id]);
  });

  test("a cancelled session does not block a new one", async () => {
    const current = (
      await owner.query<{ id: string }>(
        `select id from sessions
         where school_id = $1 and version_id = $2 and teacher_id = $3 and date = $4 and slot_id = $5`,
        [ids.nvId, ids.nvVersion, ids.nvTeacher, ids.sampleDate, ids.nvSlot],
      )
    ).rows[0];
    await owner.query("update sessions set status = 'cancelled' where id = $1", [current.id]);
    const inserted = await owner.query<{ id: string }>(
      `insert into sessions (school_id, version_id, batch_id, date, slot_id, teacher_id, room_id, status)
       values ($1, $2, $3, $4, $5, $6, $7, 'planned') returning id`,
      [ids.nvId, ids.nvVersion, ids.nvBatch, ids.sampleDate, ids.nvSlot, ids.nvTeacher, ids.nvRoom],
    );
    await owner.query("delete from sessions where id = $1", [inserted.rows[0].id]);
    await owner.query("update sessions set status = 'planned' where id = $1", [current.id]);
  });
});

describe("published versions", () => {
  test("a second published version in the same school fails", async () => {
    await expect(
      owner.query(
        `insert into timetable_versions (school_id, name, status, created_by, published_at)
         values ($1, 'Second published', 'published', 'user-nv-admin', now())`,
        [ids.nvId],
      ),
    ).rejects.toThrow();
  });

  test("each school may have its own published version", async () => {
    const count = await owner.query<{ count: string }>(
      "select count(*)::text as count from timetable_versions where status = 'published'",
    );
    expect(Number(count.rows[0].count)).toBe(2);
  });
});

describe("school isolation", () => {
  const tables = [
    "memberships",
    "teachers",
    "teacher_availability",
    "courses",
    "teacher_courses",
    "rooms",
    "time_slots",
    "school_settings",
    "holiday_years",
    "holidays",
    "holiday_session_moves",
    "batches",
    "enrollments",
    "timetable_versions",
    "placements",
    "sessions",
    "availability_requests",
    "course_allowed_slots",
    "course_exceptions",
    "course_preferred_teachers",
    "timetable_jobs",
    "audit_log",
    "invites",
  ];

  test("with no school set, school tables return no rows", async () => {
    await asSchool(null, async (query) => {
      for (const table of tables) {
        const result = await query(`select * from ${table}`);
        expect(result.rowCount).toBe(0);
      }
    });
  });

  test("New Vision cannot read or change Hill School rows, even by id", async () => {
    await asSchool(ids.nvId, async (query) => {
      for (const table of tables) {
        const rows = await query(`select * from ${table} where school_id = $1`, [ids.hillId]);
        expect(rows.rowCount).toBe(0);
      }
      const teacher = await query("select * from teachers where id = $1", [ids.hillTeacher]);
      expect(teacher.rowCount).toBe(0);
      const updated = await query("update teachers set name = 'Changed' where id = $1", [ids.hillTeacher]);
      expect(updated.rowCount).toBe(0);
      const deleted = await query("delete from rooms where id = $1", [ids.hillRoom]);
      expect(deleted.rowCount).toBe(0);
    });

    const hillTeacher = await owner.query("select name from teachers where id = $1", [ids.hillTeacher]);
    expect(hillTeacher.rows[0].name).not.toBe("Changed");
  });

  test("a New Vision session cannot use a Hill School teacher or room", async () => {
    await expect(
      owner.query(
        `insert into sessions (school_id, version_id, batch_id, date, slot_id, teacher_id, room_id, status)
         values ($1, $2, $3, '2027-01-08', $4, $5, $6, 'planned')`,
        [ids.nvId, ids.nvVersion, ids.nvBatch, ids.nvSlot, ids.hillTeacher, ids.nvRoom],
      ),
    ).rejects.toThrow();
    await expect(
      owner.query(
        `insert into sessions (school_id, version_id, batch_id, date, slot_id, teacher_id, room_id, status)
         values ($1, $2, $3, '2027-01-08', $4, $5, $6, 'planned')`,
        [ids.nvId, ids.nvVersion, ids.nvBatch, ids.nvSlot, ids.nvTeacher, ids.hillRoom],
      ),
    ).rejects.toThrow();
  });
});
