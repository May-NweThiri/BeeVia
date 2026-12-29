import { hashPassword } from "better-auth/crypto";
import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";

const LOCAL_PASSWORD = "Hive-local-2027";

config({ path: "../.env" });

if (process.env.NODE_ENV === "production") {
  throw new Error("Seed is for local use only.");
}

const ownerUrl = process.env.DATABASE_OWNER_URL;
if (!ownerUrl) {
  throw new Error("DATABASE_OWNER_URL is missing.");
}

const pool = new Pool({ connectionString: ownerUrl });

function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weekday(iso: string) {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

function sessionDates(start: string, days: number[], total: number) {
  const dates: string[] = [];
  let cursor = start;
  while (dates.length < total) {
    if (days.includes(weekday(cursor))) dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

async function main() {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(`
      truncate table
        invites, audit_log, timetable_jobs, availability_requests, holiday_session_moves, sessions, placements, enrollments, batches, timetable_versions,
        holidays, holiday_years, course_preferred_teachers, course_exceptions, course_allowed_slots, teacher_courses, teacher_availability, teachers,
        courses, rooms, time_slots, school_settings, memberships, schools,
        school_request_log, accounts, auth_sessions, verifications, users
      restart identity cascade
    `);

    const ownerId = "user-owner";
    const nvAdminId = "user-nv-admin";
    const hillAdminId = "user-hill-admin";
    await client.query(
      `insert into users (id, name, email, display_region, is_platform_owner)
       values
         ($1, 'Platform Owner', 'owner@example.test', 'MM', true),
         ($2, 'Nilar Win', 'nilar@example.test', 'MM', false),
         ($3, 'Aung Min', 'aung@example.test', 'MM', false)`,
      [ownerId, nvAdminId, hillAdminId],
    );

    const nvId = randomUUID();
    const hillId = randomUUID();
    await client.query(
      `insert into schools (id, name, short_name, time_zone, region, status)
       values
         ($1, 'New Vision', 'new-vision', 'Asia/Yangon', 'MM', 'active'),
         ($2, 'Hill School', 'hill-school', 'Asia/Yangon', 'MM', 'active')`,
      [nvId, hillId],
    );
    await client.query(
      `insert into memberships (school_id, user_id, role)
       values ($1, $2, 'admin'), ($3, $4, 'admin')`,
      [nvId, nvAdminId, hillId, hillAdminId],
    );

    await seedNewVision(client, nvId, nvAdminId);
    await seedHillSchool(client, hillId, hillAdminId);
    await seedLogins(client, nvId, hillId);
    await client.query("commit");
    console.log("Seeded New Vision and Hill School.");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

type Client = { query: Pool["query"] };

async function seedNewVision(client: Client, schoolId: string, adminId: string) {
  await client.query(
    `insert into school_settings (school_id, closed_weekdays, max_teaching_days_per_week, holidays_checked)
     values ($1, $2, 4, true)`,
    [schoolId, [3]],
  );

  const rooms = [];
  for (let number = 1; number <= 6; number += 1) {
    const id = randomUUID();
    rooms.push(id);
    await client.query(
      `insert into rooms (id, school_id, number, name, seats) values ($1, $2, $3, $4, $5)`,
      [id, schoolId, number, `Room ${number}`, number >= 5 ? 6 : 12],
    );
  }

  const slotTimes = [
    ["09:00", "10:30", false],
    ["11:00", "12:30", false],
    ["13:00", "14:30", false],
    ["15:00", "16:30", false],
    ["17:00", "18:30", true],
  ] as const;
  const slots = [];
  for (const [index, slot] of slotTimes.entries()) {
    const id = randomUUID();
    slots.push(id);
    await client.query(
      `insert into time_slots (id, school_id, start_time, end_time, is_evening, sort_order)
       values ($1, $2, $3, $4, $5, $6)`,
      [id, schoolId, slot[0], slot[1], slot[2], index + 1],
    );
  }

  const courseRows = [
    ["Architecture Drawing", 4, 2, "#DCEBFF", "#123F78", [] as number[], 2],
    ["Portfolio", 4, 2, "#D8F0E2", "#14503A", [] as number[], 2],
    ["Model Making", 4, 2, "#FFE1D6", "#7A2D12", [] as number[], 2],
    ["Software", 4, 2, "#E9E3FB", "#432F80", [] as number[], 2],
    ["Children's Art", 4, 2, "#FBE0EC", "#7A1F4B", [6, 7], 2],
    ["Junior Drawing", 4, 2, "#D5F1F5", "#0D4A55", [6, 7], 2],
    ["Intensive Architecture", 4, 2, "#DCEBFF", "#123F78", [] as number[], 1],
  ] as const;
  const courses: Record<string, string> = {};
  for (const course of courseRows) {
    const id = randomUUID();
    courses[course[0]] = id;
    await client.query(
      `insert into courses (id, school_id, name, weeks, sessions_per_week, background_colour, text_colour, allowed_weekdays, time_options_per_month)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, schoolId, course[0], course[1], course[2], course[3], course[4], course[5], course[6]],
    );
  }
  const morningSlots = [slots[0], slots[1]];
  for (const name of ["Children's Art", "Junior Drawing"]) {
    await client.query(
      `insert into course_exceptions (school_id, course_id, end_date, weekdays, slot_ids)
       values ($1, $2, '2027-05-31', $3, $4)`,
      [schoolId, courses[name], [1, 2, 4, 5], morningSlots],
    );
  }

  const teacherRows = [
    ["Daw Hnin", "Architecture Drawing", [1, 2, 4, 5], true],
    ["Ko Thet", "Portfolio", [2, 4, 6, 7], true],
    ["Ko Lin", "Model Making", [1, 2, 4, 5], false],
    ["Ma Su", "Software", [1, 2, 5, 6], false],
    ["Ma Ei", "Children's Art", [5, 6, 7], false],
    ["Daw Mya", "Junior Drawing", [6, 7], false],
  ] as const;
  const teachers: Record<string, string> = {};
  for (const teacher of teacherRows) {
    const id = randomUUID();
    teachers[teacher[0]] = id;
    await client.query(
      `insert into teachers (id, school_id, name, weekly_hour_limit, can_teach_evenings)
       values ($1, $2, $3, 25, $4)`,
      [id, schoolId, teacher[0], teacher[3]],
    );
    for (const day of teacher[2]) {
      await client.query(
        `insert into teacher_availability (school_id, teacher_id, weekday) values ($1, $2, $3)`,
        [schoolId, id, day],
      );
    }
    await client.query(
      `insert into teacher_courses (school_id, teacher_id, course_id) values ($1, $2, $3)`,
      [schoolId, id, courses[teacher[1]]],
    );
  }
  await client.query(
    `insert into teacher_courses (school_id, teacher_id, course_id) values ($1, $2, $3)`,
    [schoolId, teachers["Ma Ei"], courses["Junior Drawing"]],
  );
  await client.query(
    `insert into teacher_courses (school_id, teacher_id, course_id) values ($1, $2, $3)`,
    [schoolId, teachers["Daw Hnin"], courses["Intensive Architecture"]],
  );
  for (const teacherName of ["Ma Ei", "Daw Mya"]) {
    await client.query(
      `insert into course_preferred_teachers (school_id, course_id, teacher_id) values ($1, $2, $3)`,
      [schoolId, courses["Junior Drawing"], teachers[teacherName]],
    );
  }

  await client.query(
    `insert into holiday_years (school_id, region, year, confirmed_at, confirmed_by)
     values ($1, 'MM', 2027, now(), $2)`,
    [schoolId, adminId],
  );
  for (let day = 10; day <= 18; day += 1) {
    await client.query(
      `insert into holidays (school_id, date, name, region, status, confirmed)
       values ($1, $2, 'Thingyan', 'MM', 'confirmed', true)`,
      [schoolId, `2027-04-${String(day).padStart(2, "0")}`],
    );
  }

  const versionId = randomUUID();
  await client.query(
    `insert into timetable_versions (id, school_id, name, status, created_by, published_at)
     values ($1, $2, 'Published January 2027', 'published', $3, now())`,
    [versionId, schoolId, adminId],
  );

  const batches = [
    ["AD-A", "Architecture Drawing", "Daw Hnin", [1, 4], 0, 0, "2027-01-04", 10],
    ["AD-B", "Architecture Drawing", "Daw Hnin", [2, 5], 0, 0, "2027-01-05", 10],
    ["AD-C", "Architecture Drawing", "Daw Hnin", [1, 4], 1, 0, "2027-01-04", 10],
    ["AD-D", "Architecture Drawing", "Daw Hnin", [2, 5], 1, 1, "2027-01-05", 10],
    ["P-A", "Portfolio", "Ko Thet", [2, 4], 2, 1, "2027-01-05", 10],
    ["P-B", "Portfolio", "Ko Thet", [6, 7], 0, 1, "2027-01-02", 10],
    ["P-C", "Portfolio", "Ko Thet", [6, 7], 1, 2, "2027-01-02", 10],
    ["P-D", "Portfolio", "Ko Thet", [2, 4], 4, 1, "2027-01-05", 10],
    ["MM-A", "Model Making", "Ko Lin", [1, 4], 2, 2, "2027-01-04", 10],
    ["MM-B", "Model Making", "Ko Lin", [2, 5], 2, 3, "2027-01-05", 10],
    ["MM-C", "Model Making", "Ko Lin", [1, 4], 3, 2, "2027-01-04", 10],
    ["SW-A", "Software", "Ma Su", [1, 5], 0, 3, "2027-01-04", 10],
    ["SW-B", "Software", "Ma Su", [2, 6], 1, 3, "2027-01-05", 10],
    ["SW-OPEN", "Software", null, [], null, null, "2027-01-04", 10],
    ["CA-A", "Children's Art", "Ma Ei", [6, 7], 3, 3, "2027-01-02", 6],
    ["CA-B", "Children's Art", "Ma Ei", [6, 7], 2, 4, "2027-01-02", 6],
    ["JD-A", "Junior Drawing", "Daw Mya", [6, 7], 3, 4, "2027-01-02", 6],
    ["JD-B", "Junior Drawing", "Daw Mya", [6, 7], 1, 5, "2027-01-02", 6],
    ["AD-E", "Architecture Drawing", "Daw Hnin", [1, 4], 4, 0, "2027-01-04", 10],
    ["MM-D", "Model Making", "Ko Lin", [2, 5], 3, 0, "2027-01-05", 10],
  ] as const;

  for (const batch of batches) {
    const batchId = randomUUID();
    await client.query(
      `insert into batches (id, school_id, code, course_id, start_date, end_date, total_sessions, expected_students, minimum_students, status)
       values ($1, $2, $3, $4, $5, $6, 8, $7, 4, 'running')`,
      [batchId, schoolId, batch[0], courses[batch[1]], batch[6], "2027-01-29", batch[7]],
    );

    const teacherId = batch[2] ? teachers[batch[2]] : null;
    const slotId = batch[4] === null ? null : slots[batch[4]];
    const roomId = batch[5] === null ? null : rooms[batch[5]];
    await client.query(
      `insert into placements (school_id, version_id, batch_id, teacher_id, room_id, slot_id, weekdays, unplaced_reason)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        schoolId,
        versionId,
        batchId,
        teacherId,
        roomId,
        slotId,
        batch[3],
        teacherId ? null : "No teacher or room.",
      ],
    );

    if (!teacherId || !slotId || !roomId) continue;
    for (const date of sessionDates(batch[6], [...batch[3]], 8)) {
      await client.query(
        `insert into sessions (school_id, version_id, batch_id, date, slot_id, teacher_id, room_id, status)
         values ($1, $2, $3, $4, $5, $6, $7, 'planned')`,
        [schoolId, versionId, batchId, date, slotId, teacherId, roomId],
      );
    }
  }
}

async function seedHillSchool(client: Client, schoolId: string, adminId: string) {
  await client.query(
    `insert into school_settings (school_id, closed_weekdays, max_teaching_days_per_week, holidays_checked)
     values ($1, $2, 4, true)`,
    [schoolId, [6, 7]],
  );

  const rooms = [];
  for (let number = 1; number <= 3; number += 1) {
    const id = randomUUID();
    rooms.push(id);
    await client.query(
      `insert into rooms (id, school_id, number, name, seats) values ($1, $2, $3, $4, 10)`,
      [id, schoolId, number, `Hill Room ${number}`],
    );
  }

  const slotTimes = [
    ["09:00", "10:00"],
    ["10:00", "11:00"],
    ["11:00", "12:00"],
    ["13:00", "14:00"],
  ];
  const slots = [];
  for (const [index, slot] of slotTimes.entries()) {
    const id = randomUUID();
    slots.push(id);
    await client.query(
      `insert into time_slots (id, school_id, start_time, end_time, is_evening, sort_order)
       values ($1, $2, $3, $4, false, $5)`,
      [id, schoolId, slot[0], slot[1], index + 1],
    );
  }

  const courseId = randomUUID();
  await client.query(
    `insert into courses (id, school_id, name, weeks, sessions_per_week, background_colour, text_colour)
     values ($1, $2, 'Hill Drawing', 4, 2, '#DCEBFF', '#123F78')`,
    [courseId, schoolId],
  );

  const teacherNames = ["U Aung", "Daw Khin", "Ko Min"];
  const teachers = [];
  for (const name of teacherNames) {
    const id = randomUUID();
    teachers.push(id);
    await client.query(
      `insert into teachers (id, school_id, name, weekly_hour_limit, can_teach_evenings)
       values ($1, $2, $3, 16, false)`,
      [id, schoolId, name],
    );
    for (const day of [1, 2, 4, 5]) {
      await client.query(
        `insert into teacher_availability (school_id, teacher_id, weekday) values ($1, $2, $3)`,
        [schoolId, id, day],
      );
    }
    await client.query(
      `insert into teacher_courses (school_id, teacher_id, course_id) values ($1, $2, $3)`,
      [schoolId, id, courseId],
    );
  }

  await client.query(
    `insert into holiday_years (school_id, region, year, confirmed_at, confirmed_by)
     values ($1, 'MM', 2027, now(), $2)`,
    [schoolId, adminId],
  );
  await client.query(
    `insert into holidays (school_id, date, name, region, status, confirmed)
     values ($1, '2027-01-01', 'New Year''s Day', 'MM', 'confirmed', true)`,
    [schoolId],
  );

  const versionId = randomUUID();
  await client.query(
    `insert into timetable_versions (id, school_id, name, status, created_by, published_at)
     values ($1, $2, 'Published Hill 2027', 'published', $3, now())`,
    [versionId, schoolId, adminId],
  );

  const batchId = randomUUID();
  await client.query(
    `insert into batches (id, school_id, code, course_id, start_date, end_date, total_sessions, expected_students, minimum_students, status)
     values ($1, $2, 'HILL-A', $3, '2027-01-04', '2027-01-29', 8, 8, 4, 'running')`,
    [batchId, schoolId, courseId],
  );
  await client.query(
    `insert into placements (school_id, version_id, batch_id, teacher_id, room_id, slot_id, weekdays)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [schoolId, versionId, batchId, teachers[0], rooms[0], slots[0], [1, 4]],
  );
  for (const date of sessionDates("2027-01-04", [1, 4], 8)) {
    await client.query(
      `insert into sessions (school_id, version_id, batch_id, date, slot_id, teacher_id, room_id, status)
       values ($1, $2, $3, $4, $5, $6, $7, 'planned')`,
      [schoolId, versionId, batchId, date, slots[0], teachers[0], rooms[0]],
    );
  }
}

async function seedLogins(client: Client, nvId: string, hillId: string) {
  const passwordHash = await hashPassword(LOCAL_PASSWORD);
  const people = [
    ["user-owner", "Platform Owner", "owner@example.test"],
    ["user-nv-admin", "Nilar Win", "nilar@example.test"],
    ["user-hill-admin", "Aung Min", "aung@example.test"],
    ["user-nv-hnin", "Daw Hnin", "hnin@example.test"],
    ["user-nv-thet", "Ko Thet", "thet@example.test"],
    ["user-nv-student", "Mya Mya", "mya@example.test"],
    ["user-waiting", "Su Su", "waiting@example.test"],
    ["user-both", "Ko Ko", "koko@example.test"],
  ] as const;

  for (const person of people) {
    if (person[0] !== "user-owner" && person[0] !== "user-nv-admin" && person[0] !== "user-hill-admin") {
      await client.query(`insert into users (id, name, email) values ($1, $2, $3)`, [...person]);
    }
    await client.query(
      `insert into accounts (id, user_id, account_id, provider_id, password)
       values ($1, $2, $3, 'credential', $4)`,
      [randomUUID(), person[0], person[0], passwordHash],
    );
  }

  await client.query(`update teachers set user_id = 'user-nv-hnin' where school_id = $1 and name = 'Daw Hnin'`, [nvId]);
  await client.query(`update teachers set user_id = 'user-nv-thet' where school_id = $1 and name = 'Ko Thet'`, [nvId]);
  await client.query(
    `insert into memberships (school_id, user_id, role) values
       ($1, 'user-nv-hnin', 'teacher'),
       ($1, 'user-nv-thet', 'teacher'),
       ($1, 'user-nv-student', 'student'),
       ($1, 'user-both', 'admin'),
       ($2, 'user-both', 'admin')`,
    [nvId, hillId],
  );

  const batch = await client.query<{ id: string }>(
    `select id from batches where school_id = $1 and code = 'AD-A'`,
    [nvId],
  );
  await client.query(
    `insert into enrollments (school_id, batch_id, student_user_id) values ($1, $2, 'user-nv-student')`,
    [nvId, batch.rows[0].id],
  );

  const waitingId = randomUUID();
  await client.query(
    `insert into schools (id, name, short_name, time_zone, region, status, contact_name, contact_email)
     values ($1, 'Waiting School', 'waiting-school', 'Asia/Yangon', 'MM', 'waiting', 'Su Su', 'waiting@example.test')`,
    [waitingId],
  );
  await client.query(
    `insert into memberships (school_id, user_id, role) values ($1, 'user-waiting', 'admin')`,
    [waitingId],
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
