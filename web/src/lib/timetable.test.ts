import { config } from "dotenv";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { loadActorForTest } from "./saves";
import { pool } from "./db";
import { findFreeHref, shownTimetableVersion, weekLabel } from "./timetable";
import { readTimetablePage } from "./timetable-read";
import { cancelSession, copyPublishedToDraft, savePlacement } from "@/scheduling/db";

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

describe("timetable page data", () => {
  test("the week label uses the Monday to Sunday dates", () => {
    expect(weekLabel("2027-01-11")).toBe("11 to 17 January");
  });

  test("an open draft is shown when no timetable version is chosen", () => {
    expect(shownTimetableVersion(undefined, "draft-id")).toBe("draft");
    expect(shownTimetableVersion("published", "draft-id")).toBe("published");
    expect(shownTimetableVersion("draft", null)).toBe("published");
    expect(shownTimetableVersion(undefined, null)).toBe("published");
  });

  test("the grid shows the right classes for a room and week", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const page = await readTimetablePage(admin as typeof admin & { schoolId: string }, {
      week: "2027-01-11",
      version: "published",
      today: "2026-12-27",
    });
    const monday = page.days.find((day) => day.date === "2027-01-11")!;
    const first = monday.cells[0];
    expect(page.room?.name).toBe("Room 1");
    expect(first.kind).toBe("class");
    if (first.kind === "class") {
      expect(first.session.course).toBe("Architecture Drawing");
      expect(first.session.teacher).toBe("Daw Hnin");
    }
    const room2 = page.rooms.find((room) => room.number === 2)!;
    const other = await readTimetablePage(admin as typeof admin & { schoolId: string }, {
      week: "2027-01-11",
      room: room2.id,
      version: "published",
      today: "2026-12-27",
    });
    const otherMonday = other.days.find((day) => day.date === "2027-01-11")!;
    expect(otherMonday.cells[0].kind).not.toBe("class");
  });

  test("closed days and holidays have no Free links", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const week = await readTimetablePage(admin as typeof admin & { schoolId: string }, {
      week: "2027-01-11",
      version: "published",
      today: "2026-12-27",
    });
    const wednesday = week.days.find((day) => day.date === "2027-01-13")!;
    expect(wednesday.closed).toBe(true);
    expect(wednesday.cells.every((cell) => cell.kind !== "free")).toBe(true);

    const holidayWeek = await readTimetablePage(admin as typeof admin & { schoolId: string }, {
      week: "2027-04-12",
      version: "published",
      today: "2026-12-27",
    });
    const holiday = holidayWeek.days.find((day) => day.date === "2027-04-12")!;
    expect(holiday.holidayName).toBe("Thingyan");
    expect(holiday.cells.every((cell) => cell.kind !== "free")).toBe(true);
  });

  test("Hill School shows its own rooms and times", async () => {
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const page = await readTimetablePage(hill as typeof hill & { schoolId: string }, {
      week: "2027-01-11",
      version: "published",
      today: "2026-12-27",
    });
    expect(page.rooms.map((room) => room.name)).toEqual(["Hill Room 1", "Hill Room 2", "Hill Room 3"]);
    expect(page.slots.map((slot) => slot.label)).toEqual(["09:00–10:00", "10:00–11:00", "11:00–12:00", "13:00–14:00"]);
    expect(page.rooms.some((room) => room.name === "Room 1")).toBe(false);
    const monday = page.days.find((day) => day.date === "2027-01-11")!;
    const first = monday.cells[0];
    expect(first.kind).toBe("class");
    if (first.kind === "class") {
      expect(first.session.course).toBe("Hill Drawing");
      expect(first.session.teacher).toBe("U Aung");
    }
  });

  test("Free links to the right date and time", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const page = await readTimetablePage(admin as typeof admin & { schoolId: string }, {
      week: "2027-01-11",
      version: "published",
      today: "2026-12-27",
    });
    const monday = page.days.find((day) => day.date === "2027-01-11")!;
    const freeIndex = monday.cells.findIndex((cell) => cell.kind === "free");
    expect(freeIndex).toBeGreaterThanOrEqual(0);
    const cell = monday.cells[freeIndex];
    expect(cell.kind).toBe("free");
    if (cell.kind === "free") {
      expect(cell.href).toBe(
        findFreeHref({
          week: "2027-01-11",
          room: page.room!.id,
          version: "published",
          date: "2027-01-11",
          slot: page.slots[freeIndex].id,
        }),
      );
      expect(cell.href).toContain("date=2027-01-11");
      expect(cell.href).toContain(`slot=${page.slots[freeIndex].id}`);
    }
  });

  test("cancelling a class frees its place", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const draft = await copyPublishedToDraft(admin);
    const before = await readTimetablePage(admin as typeof admin & { schoolId: string }, {
      week: "2027-01-11",
      version: "draft",
      today: "2026-12-27",
    });
    const monday = before.days.find((day) => day.date === "2027-01-11")!;
    const first = monday.cells[0];
    expect(first.kind).toBe("class");
    if (first.kind !== "class") return;
    await cancelSession(admin, first.session.id);
    const after = await readTimetablePage(admin as typeof admin & { schoolId: string }, {
      week: "2027-01-11",
      version: "draft",
      today: "2026-12-27",
    });
    const freed = after.days.find((day) => day.date === "2027-01-11")!.cells[0];
    expect(freed.kind).toBe("free");
    const published = await owner.query(
      `select 1 from sessions s
       join timetable_versions v on v.id = s.version_id
       where v.school_id = $1 and v.status = 'published' and s.date = '2027-01-11'
         and s.room_id = $2 and s.status = 'planned' and s.slot_id = $3`,
      [ids.nvId, before.room!.id, before.slots[0].id],
    );
    expect(published.rowCount).toBeGreaterThan(0);
    expect(draft.versionId).toBeTruthy();
  });

  test("opening the timetable finds the draft class on its week and room", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const draft = await copyPublishedToDraft(admin);
    const room = await owner.query<{ id: string }>(
      `select id from rooms where school_id = $1 and name = 'Room 2'`,
      [ids.nvId],
    );
    const teacher = await owner.query<{ id: string }>(
      `select id from teachers where school_id = $1 and name = 'Ko Lin'`,
      [ids.nvId],
    );
    const slot = await owner.query<{ id: string }>(
      `select id from time_slots where school_id = $1 and start_time::text like '09:00%' limit 1`,
      [ids.nvId],
    );
    const batch = await owner.query<{ id: string }>(
      `insert into batches (school_id, code, course_id, start_date, end_date, total_sessions, expected_students, minimum_students, status)
       select $1, 'BT-SHOW', c.id, '2026-12-28', '2027-12-31', 2, 8, 4, 'planned'
       from courses c where c.school_id = $1 and c.name = 'Model Making'
       returning id`,
      [ids.nvId],
    );
    await savePlacement(admin, {
      versionId: draft.versionId,
      batchId: batch.rows[0].id,
      teacherId: teacher.rows[0].id,
      roomId: room.rows[0].id,
      slotId: slot.rows[0].id,
      weekdays: [1, 2],
    });
    const page = await readTimetablePage(admin as typeof admin & { schoolId: string }, {
      today: "2026-12-27",
    });
    expect(page.version).toBe("draft");
    expect(page.week).toBe("2026-12-28");
    expect(page.room?.name).toBe("Room 2");
    const monday = page.days.find((day) => day.date === "2026-12-28")!;
    const first = monday.cells[0];
    expect(first.kind).toBe("class");
    if (first.kind === "class") {
      expect(first.session.course).toBe("Model Making");
      expect(first.session.teacher).toBe("Ko Lin");
    }
    await owner.query(`delete from sessions where batch_id = $1`, [batch.rows[0].id]);
    await owner.query(`delete from placements where batch_id = $1`, [batch.rows[0].id]);
    await owner.query(`delete from batches where id = $1`, [batch.rows[0].id]);
  });

  test("a Hill School admin cannot read or cancel a New Vision class", async () => {
    const nv = await loadActorForTest("user-nv-admin", ids.nvId);
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const nvPage = await readTimetablePage(nv as typeof nv & { schoolId: string }, {
      week: "2027-01-11",
      version: "published",
      today: "2026-12-27",
    });
    const hillPage = await readTimetablePage(hill as typeof hill & { schoolId: string }, {
      week: "2027-01-11",
      room: nvPage.room!.id,
      version: "published",
      today: "2026-12-27",
    });
    expect(hillPage.room?.name).toBe("Hill Room 1");
    expect(hillPage.rooms.every((room) => room.name.startsWith("Hill Room"))).toBe(true);
    const monday = nvPage.days.find((day) => day.date === "2027-01-11")!;
    const first = monday.cells[0];
    expect(first.kind).toBe("class");
    if (first.kind !== "class") return;
    const draft = await copyPublishedToDraft(nv);
    const draftPage = await readTimetablePage(nv as typeof nv & { schoolId: string }, {
      week: "2027-01-11",
      version: "draft",
      today: "2026-12-27",
    });
    const draftClass = draftPage.days.find((day) => day.date === "2027-01-11")!.cells[0];
    expect(draftClass.kind).toBe("class");
    if (draftClass.kind !== "class") return;
    await expect(cancelSession(hill, draftClass.session.id)).rejects.toThrow();
    const still = await owner.query(`select status from sessions where id = $1`, [draftClass.session.id]);
    expect(still.rows[0].status).toBe("planned");
    expect(draft.versionId).toBeTruthy();
    const hillOpen = await readTimetablePage(hill as typeof hill & { schoolId: string }, {
      today: "2026-12-27",
    });
    expect(hillOpen.rooms.every((room) => room.name.startsWith("Hill Room"))).toBe(true);
    expect(hillOpen.days.some((day) => day.cells.some((cell) => cell.kind === "class" && cell.session.course === "Architecture Drawing"))).toBe(
      false,
    );
  });
});
