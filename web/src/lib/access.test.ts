import { config } from "dotenv";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { pool } from "./db";

config({ path: "../.env" });
const owner = new Pool({ connectionString: process.env.DATABASE_OWNER_URL });
import {
  SaveError,
  loadActorForTest,
  readOwnTeacher,
  readTeacher,
  saveMaxTeachingDays,
  updateTeacherName,
} from "./saves";

type Ids = {
  nvId: string;
  hillId: string;
  waitingId: string;
  nvTeacher: string;
  otherTeacher: string;
  hillTeacher: string;
};

let ids: Ids;

beforeAll(async () => {
  const schools = await owner.query<{ id: string; short_name: string }>(
    `select id, short_name from schools`,
  );
  const nvId = schools.rows.find((row) => row.short_name === "new-vision")!.id;
  const hillId = schools.rows.find((row) => row.short_name === "hill-school")!.id;
  const waitingId = schools.rows.find((row) => row.short_name === "waiting-school")!.id;
  const teachers = await owner.query<{ id: string; name: string; school_id: string }>(
    `select id, name, school_id from teachers`,
  );
  ids = {
    nvId,
    hillId,
    waitingId,
    nvTeacher: teachers.rows.find((row) => row.school_id === nvId && row.name === "Daw Hnin")!.id,
    otherTeacher: teachers.rows.find((row) => row.school_id === nvId && row.name === "Ko Thet")!.id,
    hillTeacher: teachers.rows.find((row) => row.school_id === hillId)!.id,
  };
});

afterAll(async () => {
  await pool.end();
  await owner.end();
});

describe("roles", () => {
  test("an admin can save their own school and a teacher cannot", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    await saveMaxTeachingDays(admin, 4);

    const teacher = await loadActorForTest("user-nv-hnin", ids.nvId);
    await expect(saveMaxTeachingDays(teacher, 3)).rejects.toBeInstanceOf(SaveError);
    await expect(updateTeacherName(teacher, ids.nvTeacher, "Changed")).rejects.toBeInstanceOf(SaveError);
  });

  test("a student cannot save school settings", async () => {
    const student = await loadActorForTest("user-nv-student", ids.nvId);
    await expect(saveMaxTeachingDays(student, 3)).rejects.toBeInstanceOf(SaveError);
  });

  test("a teacher can read only their own record", async () => {
    const teacher = await loadActorForTest("user-nv-hnin", ids.nvId);
    const own = await readOwnTeacher(teacher);
    expect(own?.name).toBe("Daw Hnin");
    const other = await readTeacher(teacher, ids.otherTeacher);
    expect(other).toBeNull();
  });
});

describe("school isolation", () => {
  test("a New Vision admin cannot read or change a Hill School teacher", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const hill = await readTeacher(admin, ids.hillTeacher);
    expect(hill).toBeNull();
    await expect(updateTeacherName(admin, ids.hillTeacher, "Changed")).rejects.toBeInstanceOf(SaveError);

    const still = await owner.query<{ name: string }>(`select name from teachers where id = $1`, [ids.hillTeacher]);
    expect(still.rows[0].name).not.toBe("Changed");
  });

  test("a person removed from a school loses access at once", async () => {
    await owner.query(
      `update memberships set active = false where user_id = 'user-nv-admin' and school_id = $1`,
      [ids.nvId],
    );
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    expect(admin.schoolId).toBeNull();
    await expect(saveMaxTeachingDays(admin, 4)).rejects.toBeInstanceOf(SaveError);
    await owner.query(
      `update memberships set active = true where user_id = 'user-nv-admin' and school_id = $1`,
      [ids.nvId],
    );
  });

  test("a waiting school cannot be used", async () => {
    const waiting = await loadActorForTest("user-waiting", ids.waitingId);
    expect(waiting.memberships).toHaveLength(0);
    expect(waiting.schoolId).toBeNull();
    await expect(saveMaxTeachingDays(waiting, 4)).rejects.toBeInstanceOf(SaveError);
  });

  test("a paused school can be read but not changed", async () => {
    await owner.query(`update schools set status = 'paused' where id = $1`, [ids.nvId]);
    try {
      const admin = await loadActorForTest("user-nv-admin", ids.nvId);
      expect(admin.schoolStatus).toBe("paused");
      const teacher = await readTeacher(admin, ids.nvTeacher);
      expect(teacher?.name).toBe("Daw Hnin");
      await expect(saveMaxTeachingDays(admin, 4)).rejects.toBeInstanceOf(SaveError);
    } finally {
      await owner.query(`update schools set status = 'active' where id = $1`, [ids.nvId]);
    }
  });
});
