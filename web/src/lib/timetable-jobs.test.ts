import { config } from "dotenv";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { loadActorForTest } from "./saves";
import { pool } from "./db";
import { cancelBuildJob, JobError, readLatestJob, setPlacementLock, startBuildJob } from "./timetable-jobs";
import { copyPublishedToDraft } from "@/scheduling/db";
import { saveCourse, SetupError } from "./setup-save";

config({ path: "../.env" });
const owner = new Pool({ connectionString: process.env.DATABASE_OWNER_URL });

let nvId: string;
let hillId: string;

beforeAll(async () => {
  const schools = await owner.query<{ id: string; short_name: string }>(`select id, short_name from schools`);
  nvId = schools.rows.find((row) => row.short_name === "new-vision")!.id;
  hillId = schools.rows.find((row) => row.short_name === "hill-school")!.id;
});

afterEach(async () => {
  await owner.query(`delete from timetable_jobs`);
  await owner.query(`delete from sessions where version_id in (select id from timetable_versions where status = 'draft')`);
  await owner.query(`delete from placements where version_id in (select id from timetable_versions where status = 'draft')`);
  await owner.query(`delete from timetable_versions where status = 'draft'`);
});

afterAll(async () => {
  await pool.end();
  await owner.end();
});

describe("timetable jobs", () => {
  test("an admin can start and cancel a job, and a school can have only one waiting job", async () => {
    const admin = await loadActorForTest("user-nv-admin", nvId);
    await startBuildJob(admin);
    const job = await readLatestJob(admin as typeof admin & { schoolId: string });
    expect(job?.status).toBe("waiting");
    await expect(startBuildJob(admin)).rejects.toBeInstanceOf(JobError);
    await cancelBuildJob(admin);
    expect((await readLatestJob(admin as typeof admin & { schoolId: string }))?.status).toBe("cancelled");
  });

  test("Hill School cannot see or cancel a New Vision job", async () => {
    const nv = await loadActorForTest("user-nv-admin", nvId);
    const hill = await loadActorForTest("user-hill-admin", hillId);
    await startBuildJob(nv);
    expect(await readLatestJob(hill as typeof hill & { schoolId: string })).toBeNull();
    await expect(cancelBuildJob(hill)).rejects.toBeInstanceOf(JobError);
    expect((await readLatestJob(nv as typeof nv & { schoolId: string }))?.status).toBe("waiting");
  });

  test("a Hill School admin cannot lock a New Vision class", async () => {
    const nv = await loadActorForTest("user-nv-admin", nvId);
    const hill = await loadActorForTest("user-hill-admin", hillId);
    const draft = await copyPublishedToDraft(nv);
    const batch = await owner.query<{ batch_id: string }>(
      `select batch_id from placements where version_id = $1 limit 1`,
      [draft.versionId],
    );
    await expect(setPlacementLock(hill, batch.rows[0].batch_id, true)).rejects.toBeInstanceOf(JobError);
  });

  test("a Hill School admin cannot save New Vision course rules", async () => {
    const hill = await loadActorForTest("user-hill-admin", hillId);
    const course = await owner.query<{ id: string }>(
      `select id from courses where school_id = $1 and name = 'Junior Drawing'`,
      [nvId],
    );
    await expect(
      saveCourse(hill, {
        id: course.rows[0].id,
        name: "Changed",
        weeks: "4",
        sessionsPerWeek: "2",
        colour: "junior-drawing",
        allowedWeekdays: [1],
      }),
    ).rejects.toBeInstanceOf(SetupError);
    const name = await owner.query<{ name: string }>(`select name from courses where id = $1`, [course.rows[0].id]);
    expect(name.rows[0].name).toBe("Junior Drawing");
  });
});
