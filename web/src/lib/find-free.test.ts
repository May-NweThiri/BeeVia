import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { loadActorForTest } from "./saves";
import { pool } from "./db";
import { busyTeacherNote, readFindFreePage } from "./find-free-page";
import { checkPlacement } from "@/scheduling/check";
import { findFree } from "@/scheduling/find-free";
import { problemSentence } from "@/scheduling/messages";
import { copyPublishedToDraft, saveOneClass, savePlacement, SchedulingError } from "@/scheduling/db";
import type { CheckPlacementInput } from "@/scheduling/check";

config({ path: "../.env" });
const owner = new Pool({ connectionString: process.env.DATABASE_OWNER_URL });

const settings = { closedWeekdays: [3], maxTeachingDaysPerWeek: 4 };
const slot = { id: "slot", startTime: "09:00:00", endTime: "10:30:00", isEvening: false };
const evening = { id: "eve", startTime: "17:00:00", endTime: "18:30:00", isEvening: true };
const teacher = {
  id: "t1",
  name: "Daw Hnin",
  weeklyHourLimit: 3,
  canTeachEvenings: false,
  availableWeekdays: [1, 2, 4, 5],
  courseIds: ["architecture"],
};
const room = { id: "r1", name: "Room 1", seats: 8 };

function base(overrides: Partial<CheckPlacementInput> = {}): CheckPlacementInput {
  return {
    teacher,
    room,
    courseId: "architecture",
    dates: ["2027-01-04"],
    slot,
    students: 8,
    settings,
    holidays: [],
    sessions: [],
    ...overrides,
  };
}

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
  await owner.query(`delete from sessions where batch_id in (select id from batches where code like 'FF-%')`);
  await owner.query(`delete from placements where batch_id in (select id from batches where code like 'FF-%')`);
  await owner.query(`delete from batches where code like 'FF-%'`);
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

describe("busy reasons", () => {
  test("each busy reason becomes a plain sentence", () => {
    const cases = [
      base({
        sessions: [
          {
            date: "2027-01-04",
            slotId: slot.id,
            teacherId: teacher.id,
            teacherName: teacher.name,
            roomId: "r5",
            roomName: "Room 5",
            batchId: "other",
            batchCode: "AD-A",
            hours: 1.5,
          },
        ],
      }),
      base({ dates: ["2027-01-05"], teacher: { ...teacher, availableWeekdays: [1] } }),
      base({ slot: evening }),
      base({ courseId: "software" }),
      base({
        dates: ["2027-01-04", "2027-01-05", "2027-01-07", "2027-01-08", "2027-01-09"],
        teacher: { ...teacher, weeklyHourLimit: 40, availableWeekdays: [1, 2, 4, 5, 6] },
      }),
      base({
        teacher: { ...teacher, weeklyHourLimit: 1 },
      }),
      base({ dates: ["2027-01-06"] }),
      base({ dates: ["2027-04-12"], holidays: [{ date: "2027-04-12", name: "Thingyan" }] }),
      base({ students: 10 }),
    ];
    const sentences = cases.flatMap((input) => checkPlacement(input).map(problemSentence));
    expect(sentences).toEqual(
      expect.arrayContaining([
        "Daw Hnin is teaching in Room 5.",
        "Daw Hnin does not work on Tuesday.",
        "Daw Hnin does not teach evenings.",
        "Daw Hnin cannot teach this course.",
        "Daw Hnin would teach more than 4 days that week.",
        "Daw Hnin would go over the weekly hour limit.",
        "2027-01-06 is a closed day.",
        "2027-04-12 is Thingyan.",
        "Room 1 has 8 seats.",
      ]),
    );
    const found = findFree({
      dates: ["2027-01-04"],
      slot,
      teachers: [teacher],
      rooms: [room],
      sessions: [
        {
          date: "2027-01-04",
          slotId: slot.id,
          teacherId: teacher.id,
          teacherName: teacher.name,
          roomId: room.id,
          roomName: room.name,
          batchId: "other",
          batchCode: "AD-A",
          hours: 1.5,
        },
      ],
      settings,
      holidays: [],
      courseId: "architecture",
      students: 8,
    });
    expect(busyTeacherNote(found.busyTeachers)).toContain("Daw Hnin is teaching in Room 1.");
  });
});

describe("saving from find free", () => {
  test("a confirmed holiday is unavailable even before choosing a class", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const page = await readFindFreePage({ ...admin, schoolId: ids.nvId }, { today: "2027-04-12" });
    expect(page.classChoice).toBeNull();
    expect(page.holidayNote).toBe("12 April is Thingyan. Choose another date.");
    expect(page.freeTeachers).toEqual([]);
    expect(page.freeRooms).toEqual([]);
    expect(page.nearby).toEqual([]);
  });

  test("saving one date places only that class", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const draft = await copyPublishedToDraft(admin);
    const batchId = await openBatch("FF-ONE", "2027-02-01", 4);
    const bits = await freeBits(draft.versionId, "2027-02-01");
    await saveOneClass(admin, {
      versionId: draft.versionId,
      batchId,
      teacherId: bits.teacherId,
      roomId: bits.roomId,
      slotId: bits.slotId,
      date: "2027-02-01",
    });
    const sessions = await owner.query(`select date::text from sessions where batch_id = $1`, [batchId]);
    expect(sessions.rows).toEqual([{ date: "2027-02-01" }]);
  });

  test("saving every week skips a holiday and keeps the full number of classes", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const draft = await copyPublishedToDraft(admin);
    const batchId = await openBatch("FF-WEEK", "2027-04-05", 4);
    const bits = await freeBits(draft.versionId, "2027-04-05");
    const saved = await savePlacement(admin, {
      versionId: draft.versionId,
      batchId,
      teacherId: bits.teacherId,
      roomId: bits.roomId,
      slotId: bits.slotId,
      weekdays: [1, 5],
    });
    expect(saved.dates).toEqual(["2027-04-05", "2027-04-09", "2027-04-19", "2027-04-23"]);
    expect(saved.dates).not.toContain("2027-04-12");
  });

  test("a place taken by someone else just before saving is refused", async () => {
    const first = await loadActorForTest("user-nv-admin", ids.nvId);
    const second = await loadActorForTest("user-both", ids.nvId);
    const draft = await copyPublishedToDraft(first);
    const batchA = await openBatch("FF-RACE-A", "2027-02-01", 1);
    const batchB = await openBatch("FF-RACE-B", "2027-02-01", 1);
    const bits = await freeBits(draft.versionId, "2027-02-01");
    await saveOneClass(first, {
      versionId: draft.versionId,
      batchId: batchA,
      teacherId: bits.teacherId,
      roomId: bits.roomId,
      slotId: bits.slotId,
      date: "2027-02-01",
    });
    await expect(
      saveOneClass(second, {
        versionId: draft.versionId,
        batchId: batchB,
        teacherId: bits.teacherId,
        roomId: bits.roomId,
        slotId: bits.slotId,
        date: "2027-02-01",
      }),
    ).rejects.toBeInstanceOf(SchedulingError);
  });

  test("a Hill School admin cannot save a New Vision class", async () => {
    const nv = await loadActorForTest("user-nv-admin", ids.nvId);
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const draft = await copyPublishedToDraft(nv);
    const batchId = await openBatch("FF-ISO", "2027-02-01", 1);
    const bits = await freeBits(draft.versionId, "2027-02-01");
    await expect(
      saveOneClass(hill, {
        versionId: draft.versionId,
        batchId,
        teacherId: bits.teacherId,
        roomId: bits.roomId,
        slotId: bits.slotId,
        date: "2027-02-01",
      }),
    ).rejects.toBeInstanceOf(SchedulingError);
    const page = await readFindFreePage(hill as typeof hill & { schoolId: string }, {
      week: "2027-01-11",
      version: "published",
      today: "2026-12-27",
    });
    expect(page.classes.every((item) => !item.label.startsWith("AD-"))).toBe(true);
  });

  test("Find free lists every class and shows free teachers and rooms", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const page = await readFindFreePage(admin as typeof admin & { schoolId: string }, {
      week: "2026-12-28",
      date: "2026-12-28",
      version: "published",
      today: "2026-12-28",
    });
    expect(page.classes.map((item) => item.label)).toEqual(
      expect.arrayContaining(["AD-A · Architecture Drawing", "SW-OPEN · Software"]),
    );
    expect(page.freeTeachers.length).toBeGreaterThan(0);
    expect(page.freeRooms.length).toBeGreaterThan(0);
    expect(page.freeTeachers.some((teacher) => teacher.name === "Daw Hnin")).toBe(true);
    expect(page.freeRooms.some((room) => room.name === "Room 1")).toBe(true);
  });
});

async function openBatch(code: string, startDate: string, total: number) {
  const id = randomUUID();
  const course = await owner.query<{ id: string }>(
    `select id from courses where school_id = $1 and name = 'Software'`,
    [ids.nvId],
  );
  await owner.query(
    `insert into batches (id, school_id, code, course_id, start_date, end_date, total_sessions, expected_students, minimum_students, status)
     values ($1, $2, $3, $4, $5, '2027-12-31', $6, 8, 4, 'planned')`,
    [id, ids.nvId, `${code}-${id.slice(0, 8)}`, course.rows[0].id, startDate, total],
  );
  return id;
}

async function freeBits(versionId: string, date: string) {
  const teacher = await owner.query<{ id: string }>(
    `select id from teachers where school_id = $1 and name = 'Ma Su'`,
    [ids.nvId],
  );
    const room = await owner.query<{ id: string }>(
    `select id from rooms where school_id = $1 and name = 'Room 1'`,
    [ids.nvId],
  );
  const slot = await owner.query<{ id: string }>(
    `select id from time_slots where school_id = $1 and start_time = '15:00'`,
    [ids.nvId],
  );
  const busy = await owner.query(
    `select 1 from sessions where version_id = $1 and date = $2 and slot_id = $3 and status = 'planned'
       and (teacher_id = $4 or room_id = $5)`,
    [versionId, date, slot.rows[0].id, teacher.rows[0].id, room.rows[0].id],
  );
  if (busy.rowCount) throw new Error("The sample slot for the test is not free.");
  return { teacherId: teacher.rows[0].id, roomId: room.rows[0].id, slotId: slot.rows[0].id };
}
