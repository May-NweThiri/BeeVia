import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { loadActorForTest } from "./saves";
import { pool } from "./db";
import { existingImportKeys, previewImport, runImport } from "./setup-import";
import { listBatches, listCourses, listRooms, listTeachers, readCourse, readGuide, readSchoolSetup } from "./setup-read";
import {
  createAccount,
  makeInactive,
  markHolidaysChecked,
  saveBatch,
  saveCourse,
  saveRoom,
  saveSchool,
  saveTeacher,
  setTeacherPaused,
  SetupError,
} from "./setup-save";

config({ path: "../.env" });
const owner = new Pool({ connectionString: process.env.DATABASE_OWNER_URL });

type Ids = { nvId: string; hillId: string };
let ids: Ids;
const stamp = Date.now();

beforeAll(async () => {
  const schools = await owner.query<{ id: string; short_name: string }>(`select id, short_name from schools`);
  ids = {
    nvId: schools.rows.find((row) => row.short_name === "new-vision")!.id,
    hillId: schools.rows.find((row) => row.short_name === "hill-school")!.id,
  };
});

afterAll(async () => {
  await pool.end();
  await owner.end();
});

describe("setup guide", () => {
  test("a new school goes from empty to its first batch", async () => {
    const schoolId = randomUUID();
    const userId = `user-guide-${stamp}`;
    await owner.query(
      `insert into schools (id, name, short_name, time_zone, region, status)
       values ($1, 'Guide School', $2, 'Asia/Yangon', 'MM', 'active')`,
      [schoolId, `guide-${stamp}`],
    );
    await owner.query(
      `insert into school_settings (school_id, closed_weekdays, max_teaching_days_per_week)
       values ($1, '{}', 5)`,
      [schoolId],
    );
    await owner.query(`insert into users (id, name, email) values ($1, 'Guide Admin', $2)`, [
      userId,
      `guide-${stamp}@example.test`,
    ]);
    await owner.query(`insert into memberships (school_id, user_id, role) values ($1, $2, 'admin')`, [
      schoolId,
      userId,
    ]);

    try {
      const admin = await loadActorForTest(userId, schoolId);
      let steps = await readGuide(admin);
      expect(steps.every((step) => !step.done)).toBe(true);

      await saveSchool(admin, {
        name: "Guide School",
        timeZone: "Asia/Yangon",
        region: "MM",
        closedWeekdays: [3],
        maxDays: "4",
        slots: [{ start: "09:00", end: "10:30", evening: false }],
        confirm: true,
      });
      await saveRoom(admin, { number: "1", name: "Room 1", seats: "12" });
      await saveCourse(admin, {
        name: "Guide Drawing",
        weeks: "4",
        sessionsPerWeek: "2",
        colour: "green",
      });
      const courses = await owner.query<{ id: string }>(`select id from courses where school_id = $1`, [schoolId]);
      await saveTeacher(admin, {
        name: "Daw Guide",
        courseIds: [courses.rows[0].id],
        weeklyHourLimit: "20",
        evenings: false,
        days: [1, 2],
      });
      await markHolidaysChecked(admin);
      await saveBatch(admin, {
        code: "G-A",
        courseId: courses.rows[0].id,
        startDate: "2027-01-04",
        endDate: "2027-01-29",
        expectedStudents: "8",
        minimumStudents: "4",
        totalSessions: "",
      });

      steps = await readGuide(admin);
      expect(steps.every((step) => step.done)).toBe(true);

      const audit = await owner.query(`select 1 from audit_log where school_id = $1`, [schoolId]);
      expect(audit.rowCount).toBeGreaterThan(0);
    } finally {
      await owner.query(`delete from audit_log where school_id = $1`, [schoolId]);
      await owner.query(`delete from teacher_availability where school_id = $1`, [schoolId]);
      await owner.query(`delete from teacher_courses where school_id = $1`, [schoolId]);
      await owner.query(`delete from batches where school_id = $1`, [schoolId]);
      await owner.query(`delete from teachers where school_id = $1`, [schoolId]);
      await owner.query(`delete from course_preferred_teachers where school_id = $1`, [schoolId]);
      await owner.query(`delete from course_exceptions where school_id = $1`, [schoolId]);
      await owner.query(`delete from course_allowed_slots where school_id = $1`, [schoolId]);
      await owner.query(`delete from courses where school_id = $1`, [schoolId]);
      await owner.query(`delete from rooms where school_id = $1`, [schoolId]);
      await owner.query(`delete from time_slots where school_id = $1`, [schoolId]);
      await owner.query(`delete from memberships where school_id = $1`, [schoolId]);
      await owner.query(`delete from school_settings where school_id = $1`, [schoolId]);
      await owner.query(`delete from schools where id = $1`, [schoolId]);
      await owner.query(`delete from users where id = $1`, [userId]);
    }
  });
});

describe("a new school", () => {
  test("does not show or change another school's class times", async () => {
    const schoolId = randomUUID();
    const userId = `user-slots-${stamp}`;
    await owner.query(
      `insert into schools (id, name, short_name, time_zone, region, status)
       values ($1, 'Slot School', $2, 'Asia/Yangon', 'MM', 'active')`,
      [schoolId, `slots-${stamp}`],
    );
    await owner.query(
      `insert into school_settings (school_id, closed_weekdays, max_teaching_days_per_week)
       values ($1, '{}', 5)`,
      [schoolId],
    );
    await owner.query(`insert into users (id, name, email) values ($1, 'Slot Admin', $2)`, [
      userId,
      `slots-${stamp}@example.test`,
    ]);
    await owner.query(`insert into memberships (school_id, user_id, role) values ($1, $2, 'admin')`, [schoolId, userId]);

    try {
      const admin = await loadActorForTest(userId, schoolId);
      const before = await owner.query<{ count: string }>(
        `select count(*)::text as count from time_slots where school_id = $1`,
        [ids.nvId],
      );
      const setup = await readSchoolSetup(admin);
      expect(setup.slots).toEqual([]);
      const steps = await readGuide(admin);
      expect(steps.find((step) => step.id === "school")?.done).toBe(false);

      await saveSchool(admin, {
        name: "Slot School",
        timeZone: "Asia/Yangon",
        region: "MM",
        closedWeekdays: [],
        maxDays: "5",
        slots: [{ start: "08:00", end: "09:00", evening: false }],
        confirm: true,
      });

      const own = await owner.query<{ start_time: string }>(
        `select start_time::text from time_slots where school_id = $1 and active = true`,
        [schoolId],
      );
      expect(own.rows.map((row) => row.start_time.slice(0, 5))).toEqual(["08:00"]);
      const after = await owner.query<{ count: string }>(
        `select count(*)::text as count from time_slots where school_id = $1`,
        [ids.nvId],
      );
      expect(after.rows[0].count).toBe(before.rows[0].count);
      const nvSetup = await readSchoolSetup(await loadActorForTest("user-nv-admin", ids.nvId));
      expect(nvSetup.slots.some((slot) => slot.start_time.startsWith("08:00"))).toBe(false);
    } finally {
      await owner.query(`delete from audit_log where school_id = $1`, [schoolId]);
      await owner.query(`delete from time_slots where school_id = $1`, [schoolId]);
      await owner.query(`delete from memberships where school_id = $1`, [schoolId]);
      await owner.query(`delete from school_settings where school_id = $1`, [schoolId]);
      await owner.query(`delete from schools where id = $1`, [schoolId]);
      await owner.query(`delete from users where id = $1`, [userId]);
    }
  });

  test("does not show another school's teachers, and cannot save one on a course", async () => {
    const schoolId = randomUUID();
    const userId = `user-teachers-${stamp}`;
    await owner.query(
      `insert into schools (id, name, short_name, time_zone, region, status)
       values ($1, 'Teacher School', $2, 'Asia/Yangon', 'MM', 'active')`,
      [schoolId, `teachers-${stamp}`],
    );
    await owner.query(
      `insert into school_settings (school_id, closed_weekdays, max_teaching_days_per_week)
       values ($1, '{}', 5)`,
      [schoolId],
    );
    await owner.query(`insert into users (id, name, email) values ($1, 'Teacher Admin', $2)`, [
      userId,
      `teachers-${stamp}@example.test`,
    ]);
    await owner.query(`insert into memberships (school_id, user_id, role) values ($1, $2, 'admin')`, [schoolId, userId]);

    try {
      const admin = await loadActorForTest(userId, schoolId);
      expect(await listTeachers(admin)).toEqual([]);
      expect(await listRooms(admin)).toEqual([]);
      const other = await owner.query<{ id: string }>(
        `select id from teachers where school_id = $1 and name = 'Daw Hnin'`,
        [ids.nvId],
      );
      await saveCourse(admin, {
        name: "Own Course",
        weeks: "4",
        sessionsPerWeek: "2",
        colour: "blue",
      });
      const saved = await owner.query<{ id: string }>(`select id from courses where school_id = $1 and name = 'Own Course'`, [
        schoolId,
      ]);
      expect(saved.rowCount).toBe(1);
      await expect(
        saveCourse(admin, {
          name: "Other Teacher Course",
          weeks: "4",
          sessionsPerWeek: "2",
          colour: "blue",
          preferredTeacherIds: [other.rows[0].id],
        }),
      ).rejects.toBeInstanceOf(SetupError);
      const leaked = await owner.query(`select 1 from courses where school_id = $1 and name = 'Other Teacher Course'`, [
        schoolId,
      ]);
      expect(leaked.rowCount).toBe(0);
    } finally {
      await owner.query(`delete from course_preferred_teachers where school_id = $1`, [schoolId]);
      await owner.query(`delete from courses where school_id = $1`, [schoolId]);
      await owner.query(`delete from audit_log where school_id = $1`, [schoolId]);
      await owner.query(`delete from memberships where school_id = $1`, [schoolId]);
      await owner.query(`delete from school_settings where school_id = $1`, [schoolId]);
      await owner.query(`delete from schools where id = $1`, [schoolId]);
      await owner.query(`delete from users where id = $1`, [userId]);
    }
  });
});

describe("setup pages", () => {
  test("an admin can add, edit and make inactive a teacher, room, course and batch", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const teacherName = `Test Teacher ${stamp}`;
    const roomName = `Test Room ${stamp}`;
    const courseName = `Test Course ${stamp}`;
    const batchCode = `T-${stamp}`;

    await saveTeacher(admin, {
      name: teacherName,
      courseIds: [],
      weeklyHourLimit: "12",
      evenings: false,
      days: [1, 2],
    });
    const teacher = (await listTeachers(admin)).find((row) => row.name === teacherName)!;
    await saveTeacher(admin, {
      id: teacher.id,
      name: `${teacherName} Edited`,
      courseIds: [],
      weeklyHourLimit: "14",
      evenings: true,
      days: [1, 4],
    });
    await setTeacherPaused(admin, teacher.id, true);
    expect((await listTeachers(admin)).find((row) => row.id === teacher.id)?.paused).toBe(true);
    await setTeacherPaused(admin, teacher.id, false);
    expect((await makeInactive(admin, "teacher", teacher.id, false)).needsConfirm).toBe(true);
    await makeInactive(admin, "teacher", teacher.id, true);

    await saveRoom(admin, { number: String(80 + (stamp % 10)), name: roomName, seats: "8" });
    const room = (await listRooms(admin)).find((row) => row.name === roomName)!;
    await saveRoom(admin, { id: room.id, number: String(room.number), name: `${roomName} Edited`, seats: "9" });
    await makeInactive(admin, "room", room.id, true);
    expect((await listRooms(admin)).find((row) => row.id === room.id)?.active).toBe(false);

    await saveCourse(admin, {
      name: courseName,
      weeks: "3",
      sessionsPerWeek: "2",
      colour: "purple",
    });
    const course = await owner.query<{ id: string }>(`select id from courses where school_id = $1 and name = $2`, [
      ids.nvId,
      courseName,
    ]);
    await saveCourse(admin, {
      id: course.rows[0].id,
      name: `${courseName} Edited`,
      weeks: "4",
      sessionsPerWeek: "2",
      colour: "purple",
    });
    const child = await owner.query<{ id: string; weeks: number }>(
      `select id, weeks from courses where school_id = $1 and name = $2`,
      [ids.nvId, "Children's Art"],
    );
    const childCourse = await readCourse(admin, child.rows[0].id);
    await saveCourse(admin, {
      id: child.rows[0].id,
      name: "Children's Art",
      weeks: String(childCourse!.weeks),
      sessionsPerWeek: String(childCourse!.sessions_per_week),
      colour: "pink",
      allowedWeekdays: childCourse!.allowed_weekdays,
      allowedSlotIds: childCourse!.allowedSlotIds,
      timeOptionsPerMonth: String(childCourse!.time_options_per_month),
      preferredTeacherIds: childCourse!.preferredTeacherIds,
      exceptionEndDate: childCourse!.exception?.end_date,
      exceptionWeekdays: childCourse!.exception?.weekdays,
      exceptionSlotIds: childCourse!.exception?.slot_ids,
    });
    const kept = await readCourse(admin, child.rows[0].id);
    expect(kept?.exception?.end_date).toBe("2027-05-31");
    expect(kept?.allowed_weekdays).toEqual([6, 7]);
    await saveBatch(admin, {
      code: batchCode,
      courseId: course.rows[0].id,
      startDate: "2027-02-01",
      endDate: "2027-02-26",
      expectedStudents: "8",
      minimumStudents: "4",
      totalSessions: "6",
    });
    const batch = await owner.query<{ id: string }>(`select id from batches where school_id = $1 and code = $2`, [
      ids.nvId,
      batchCode,
    ]);
    await saveBatch(admin, {
      id: batch.rows[0].id,
      code: batchCode,
      courseId: course.rows[0].id,
      startDate: "2027-02-02",
      endDate: "2027-02-27",
      expectedStudents: "9",
      minimumStudents: "4",
      totalSessions: "7",
    });
    await makeInactive(admin, "batch", batch.rows[0].id, true);
    expect((await listBatches(admin)).filter((row) => row.active).some((row) => row.id === batch.rows[0].id)).toBe(false);
    await makeInactive(admin, "course", course.rows[0].id, true);
    expect((await listCourses(admin)).filter((row) => row.active).some((row) => row.id === course.rows[0].id)).toBe(
      false,
    );

    const edited = await owner.query<{ name: string; active: boolean }>(
      `select name, active from teachers where id = $1`,
      [teacher.id],
    );
    expect(edited.rows[0]).toEqual({ name: `${teacherName} Edited`, active: false });
  });

  test("saving the school asks before a change that affects planned classes, and does not move them", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const before = await owner.query<{ date: string }>(
      `select date::text from sessions where school_id = $1 and status = 'planned' order by date limit 1`,
      [ids.nvId],
    );
    const school = await owner.query<{ name: string; time_zone: string; region: string }>(
      `select name, time_zone, region from schools where id = $1`,
      [ids.nvId],
    );
    const slots = await owner.query<{ id: string; start_time: string; end_time: string; is_evening: boolean }>(
      `select id, start_time::text, end_time::text, is_evening from time_slots where school_id = $1 and active = true order by sort_order`,
      [ids.nvId],
    );
    const asked = await saveSchool(admin, {
      name: school.rows[0].name,
      timeZone: school.rows[0].time_zone,
      region: school.rows[0].region,
      closedWeekdays: [3, 1],
      maxDays: "4",
      slots: slots.rows.map((slot) => ({
        id: slot.id,
        start: slot.start_time.slice(0, 5),
        end: slot.end_time.slice(0, 5),
        evening: slot.is_evening,
      })),
      confirm: false,
    });
    expect(asked.needsConfirm).toBe(true);
    expect(asked.sessions.length).toBeGreaterThan(0);

    await saveSchool(admin, {
      name: school.rows[0].name,
      timeZone: school.rows[0].time_zone,
      region: "MM",
      closedWeekdays: [3],
      maxDays: "4",
      slots: slots.rows.map((slot) => ({
        id: slot.id,
        start: slot.start_time.slice(0, 5),
        end: slot.end_time.slice(0, 5),
        evening: slot.is_evening,
      })),
      confirm: true,
    });
    const after = await owner.query<{ date: string }>(
      `select date::text from sessions where school_id = $1 and status = 'planned' order by date limit 1`,
      [ids.nvId],
    );
    expect(after.rows[0].date).toBe(before.rows[0].date);
  });

  test("an admin can create a login and make it inactive", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const email = `login-${stamp}@example.test`;
    const link = await createAccount(admin, {
      name: "Test Login",
      email,
      role: "admin",
      teacherId: "",
      batchId: "",
    });
    expect(link).toContain("/set-password?token=");
    const membership = await owner.query<{ id: string }>(
      `select m.id from memberships m join users u on u.id = m.user_id where u.email = $1`,
      [email],
    );
    await makeInactive(admin, "account", membership.rows[0].id, true);
    const active = await owner.query<{ active: boolean }>(`select active from memberships where id = $1`, [
      membership.rows[0].id,
    ]);
    expect(active.rows[0].active).toBe(false);
  });
});

describe("import", () => {
  test("an import goes only into the admin's own school", async () => {
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const nv = await loadActorForTest("user-nv-admin", ids.nvId);
    const name = `Hill Import ${stamp}`;
    const csv = `Name,Days,Weekly hours,Evenings\n${name},"Monday, Tuesday",16,No\n`;
    const mapping = { name: 0, courses: -1, weeklyHourLimit: 2, evenings: 3, days: 1 };
    await runImport(hill, "teachers", csv, mapping);
    expect((await listTeachers(hill)).some((row) => row.name === name)).toBe(true);
    expect((await listTeachers(nv)).some((row) => row.name === name)).toBe(false);
  });

  test("an import with one bad row saves the good row only", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const good = 90 + (stamp % 5);
    const csv = `Number,Name,Seats\n${good},Good Room,10\n${good + 20},Bad Room,\n`;
    const mapping = { number: 0, name: 1, seats: 2 };
    const preview = previewImport("rooms", csv, mapping, await existingImportKeys(admin, "rooms"));
    expect(preview.rows[1].problems.length).toBeGreaterThan(0);
    const result = await runImport(admin, "rooms", csv, mapping);
    expect(result.saved).toBe(1);
    expect(result.problems).toHaveLength(1);
    expect((await listRooms(admin)).some((row) => row.number === good)).toBe(true);
    expect((await listRooms(admin)).some((row) => row.name === "Bad Room")).toBe(false);
  });

  test("importing the same file twice does not create copies", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const name = `Copy Course ${stamp}`;
    const csv = `Name,Weeks,Sessions a week,Colour\n${name},4,2,Green\n`;
    const mapping = { name: 0, weeks: 1, sessionsPerWeek: 2, colour: 3 };
    await runImport(admin, "courses", csv, mapping);
    await runImport(admin, "courses", csv, mapping);
    const count = await owner.query<{ count: string }>(
      `select count(*)::text as count from courses where school_id = $1 and name = $2`,
      [ids.nvId, name],
    );
    expect(count.rows[0].count).toBe("1");
  });
});

describe("setup isolation", () => {
  test("a second school cannot change another school's teacher", async () => {
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const nvTeacher = await owner.query<{ id: string }>(
      `select id from teachers where school_id = $1 and name = 'Daw Hnin'`,
      [ids.nvId],
    );
    await expect(
      saveTeacher(hill, {
        id: nvTeacher.rows[0].id,
        name: "Changed",
        courseIds: [],
        weeklyHourLimit: "10",
        evenings: false,
        days: [1],
      }),
    ).rejects.toBeInstanceOf(SetupError);
    const still = await owner.query<{ name: string }>(`select name from teachers where id = $1`, [nvTeacher.rows[0].id]);
    expect(still.rows[0].name).toBe("Daw Hnin");
  });

  test("a second school cannot pause another school's teacher", async () => {
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const nvTeacher = await owner.query<{ id: string; paused: boolean }>(
      `select id, paused from teachers where school_id = $1 and name = 'Daw Hnin'`,
      [ids.nvId],
    );
    await expect(setTeacherPaused(hill, nvTeacher.rows[0].id, true)).rejects.toBeInstanceOf(SetupError);
    const still = await owner.query<{ paused: boolean }>(`select paused from teachers where id = $1`, [nvTeacher.rows[0].id]);
    expect(still.rows[0].paused).toBe(false);
  });

  test("a second school cannot change another school's course", async () => {
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const nvCourse = await owner.query<{ id: string; name: string }>(
      `select id, name from courses where school_id = $1 and name = 'Portfolio'`,
      [ids.nvId],
    );
    await expect(
      saveCourse(hill, {
        id: nvCourse.rows[0].id,
        name: "Changed",
        weeks: "4",
        sessionsPerWeek: "2",
        colour: "green",
      }),
    ).rejects.toBeInstanceOf(SetupError);
    const still = await owner.query<{ name: string }>(`select name from courses where id = $1`, [nvCourse.rows[0].id]);
    expect(still.rows[0].name).toBe("Portfolio");
  });

  test("a second school cannot add a batch to another school's course", async () => {
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const nvCourse = await owner.query<{ id: string }>(
      `select id from courses where school_id = $1 and name = 'Portfolio'`,
      [ids.nvId],
    );
    await expect(
      saveBatch(hill, {
        code: "",
        courseId: nvCourse.rows[0].id,
        startDate: "2027-02-01",
        endDate: "2027-02-26",
        expectedStudents: "8",
        minimumStudents: "4",
        totalSessions: "6",
      }),
    ).rejects.toBeInstanceOf(SetupError);
    const leftover = await owner.query<{ count: string }>(
      `select count(*)::text as count from batches where school_id = $1 and course_id = $2`,
      [ids.hillId, nvCourse.rows[0].id],
    );
    expect(leftover.rows[0].count).toBe("0");
  });

  test("an ended batch name cannot be used again", async () => {
    const admin = await loadActorForTest("user-nv-admin", ids.nvId);
    const course = await owner.query<{ id: string }>(
      `select id from courses where school_id = $1 and name = 'Portfolio'`,
      [ids.nvId],
    );
    const code = `END-${stamp}`;
    await saveBatch(admin, {
      code,
      courseId: course.rows[0].id,
      startDate: "2026-12-01",
      endDate: "2026-12-10",
      expectedStudents: "8",
      minimumStudents: "4",
      totalSessions: "4",
    });
    const batch = await owner.query<{ id: string }>(`select id from batches where school_id = $1 and code = $2`, [
      ids.nvId,
      code,
    ]);
    await expect(
      saveBatch(admin, {
        code,
        courseId: course.rows[0].id,
        startDate: "2027-02-01",
        endDate: "2027-02-26",
        expectedStudents: "8",
        minimumStudents: "4",
        totalSessions: "6",
      }),
    ).rejects.toMatchObject({ message: "That batch name has ended and cannot be used again." });
    await makeInactive(admin, "batch", batch.rows[0].id, true);
  });

  test("a second school cannot change another school's batch end date", async () => {
    const hill = await loadActorForTest("user-hill-admin", ids.hillId);
    const nvBatch = await owner.query<{ id: string; course_id: string; code: string; start_date: string; end_date: string }>(
      `select id, course_id, code, start_date::text, end_date::text from batches where school_id = $1 limit 1`,
      [ids.nvId],
    );
    await expect(
      saveBatch(hill, {
        id: nvBatch.rows[0].id,
        code: nvBatch.rows[0].code,
        courseId: nvBatch.rows[0].course_id,
        startDate: nvBatch.rows[0].start_date,
        endDate: "2027-12-31",
        expectedStudents: "8",
        minimumStudents: "4",
        totalSessions: "6",
      }),
    ).rejects.toBeInstanceOf(SetupError);
    const still = await owner.query<{ end_date: string }>(`select end_date::text from batches where id = $1`, [
      nvBatch.rows[0].id,
    ]);
    expect(still.rows[0].end_date).toBe(nvBatch.rows[0].end_date);
  });

  test("a teacher cannot save setup data", async () => {
    const teacher = await loadActorForTest("user-nv-hnin", ids.nvId);
    await expect(saveRoom(teacher, { number: "99", name: "No", seats: "4" })).rejects.toBeInstanceOf(SetupError);
  });
});
