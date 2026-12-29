import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { ownMembershipRead, schoolIsolation } from "./rls";

export const schoolStatus = pgEnum("school_status", ["waiting", "active", "paused"]);
export const membershipRole = pgEnum("membership_role", ["admin", "teacher", "student"]);
export const holidayStatus = pgEnum("holiday_status", [
  "confirmed",
  "estimated",
  "school_closing_day",
]);
export const batchStatus = pgEnum("batch_status", ["planned", "running", "finished", "cancelled"]);
export const versionStatus = pgEnum("timetable_version_status", ["draft", "published", "archived"]);
export const sessionStatus = pgEnum("session_status", ["planned", "cancelled"]);
export const jobStatus = pgEnum("timetable_job_status", [
  "waiting",
  "running",
  "finished",
  "failed",
  "cancelled",
]);

const positive = (name: string, column: unknown) => check(name, sql`${column} > 0`);

export const schools = pgTable("schools", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  shortName: text("short_name").notNull().unique(),
  timeZone: text("time_zone").notNull(),
  region: text("region").notNull(),
  status: schoolStatus("status").notNull().default("waiting"),
  contactName: text("contact_name"),
  contactEmail: text("contact_email"),
});

function schoolColumns() {
  return {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: uuid("school_id").notNull(),
  };
}

export const memberships = pgTable(
  "memberships",
  {
    ...schoolColumns(),
    userId: text("user_id").notNull(),
    role: membershipRole("role").notNull(),
    active: boolean("active").notNull().default(true),
  },
  (table) => [
    unique("memberships_school_id_id").on(table.schoolId, table.id),
    unique("memberships_school_user").on(table.schoolId, table.userId),
    foreignKey({
      columns: [table.schoolId],
      foreignColumns: [schools.id],
    }),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
    }),
    schoolIsolation("memberships"),
    ownMembershipRead(),
  ],
).enableRLS();

export const teachers = pgTable(
  "teachers",
  {
    ...schoolColumns(),
    name: text("name").notNull(),
    userId: text("user_id"),
    weeklyHourLimit: numeric("weekly_hour_limit", { precision: 5, scale: 2 }).notNull(),
    canTeachEvenings: boolean("can_teach_evenings").notNull().default(false),
    paused: boolean("paused").notNull().default(false),
    active: boolean("active").notNull().default(true),
  },
  (table) => [
    unique("teachers_school_id_id").on(table.schoolId, table.id),
    unique("teachers_school_name").on(table.schoolId, table.name),
    foreignKey({ columns: [table.schoolId], foreignColumns: [schools.id] }),
    foreignKey({ columns: [table.userId], foreignColumns: [users.id] }),
    positive("teachers_hour_limit_positive", table.weeklyHourLimit),
    schoolIsolation("teachers"),
  ],
).enableRLS();

export const teacherAvailability = pgTable(
  "teacher_availability",
  {
    ...schoolColumns(),
    teacherId: uuid("teacher_id").notNull(),
    weekday: integer("weekday").notNull(),
  },
  (table) => [
    unique("teacher_availability_school_id_id").on(table.schoolId, table.id),
    unique("teacher_availability_day").on(table.schoolId, table.teacherId, table.weekday),
    foreignKey({
      columns: [table.schoolId, table.teacherId],
      foreignColumns: [teachers.schoolId, teachers.id],
    }).onDelete("restrict"),
    check("teacher_availability_weekday", sql`${table.weekday} between 1 and 7`),
    schoolIsolation("teacher_availability"),
  ],
).enableRLS();

export const courses = pgTable(
  "courses",
  {
    ...schoolColumns(),
    name: text("name").notNull(),
    weeks: integer("weeks").notNull(),
    sessionsPerWeek: integer("sessions_per_week").notNull(),
    backgroundColour: text("background_colour").notNull(),
    textColour: text("text_colour").notNull(),
    allowedWeekdays: integer("allowed_weekdays").array().notNull().default([]),
    timeOptionsPerMonth: integer("time_options_per_month").notNull().default(2),
    active: boolean("active").notNull().default(true),
  },
  (table) => [
    unique("courses_school_id_id").on(table.schoolId, table.id),
    unique("courses_school_name").on(table.schoolId, table.name),
    foreignKey({ columns: [table.schoolId], foreignColumns: [schools.id] }),
    positive("courses_weeks_positive", table.weeks),
    positive("courses_sessions_positive", table.sessionsPerWeek),
    positive("courses_time_options_positive", table.timeOptionsPerMonth),
    schoolIsolation("courses"),
  ],
).enableRLS();

export const teacherCourses = pgTable(
  "teacher_courses",
  {
    ...schoolColumns(),
    teacherId: uuid("teacher_id").notNull(),
    courseId: uuid("course_id").notNull(),
  },
  (table) => [
    unique("teacher_courses_school_id_id").on(table.schoolId, table.id),
    unique("teacher_courses_pair").on(table.schoolId, table.teacherId, table.courseId),
    foreignKey({
      columns: [table.schoolId, table.teacherId],
      foreignColumns: [teachers.schoolId, teachers.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.schoolId, table.courseId],
      foreignColumns: [courses.schoolId, courses.id],
    }).onDelete("restrict"),
    schoolIsolation("teacher_courses"),
  ],
).enableRLS();

export const rooms = pgTable(
  "rooms",
  {
    ...schoolColumns(),
    number: integer("number").notNull(),
    name: text("name").notNull(),
    seats: integer("seats").notNull(),
    active: boolean("active").notNull().default(true),
  },
  (table) => [
    unique("rooms_school_id_id").on(table.schoolId, table.id),
    unique("rooms_school_number").on(table.schoolId, table.number),
    foreignKey({ columns: [table.schoolId], foreignColumns: [schools.id] }),
    positive("rooms_seats_positive", table.seats),
    schoolIsolation("rooms"),
  ],
).enableRLS();

export const timeSlots = pgTable(
  "time_slots",
  {
    ...schoolColumns(),
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
    isEvening: boolean("is_evening").notNull().default(false),
    sortOrder: integer("sort_order").notNull(),
    active: boolean("active").notNull().default(true),
  },
  (table) => [
    unique("time_slots_school_id_id").on(table.schoolId, table.id),
    unique("time_slots_school_order").on(table.schoolId, table.sortOrder),
    foreignKey({ columns: [table.schoolId], foreignColumns: [schools.id] }),
    check("time_slots_end_after_start", sql`${table.endTime} > ${table.startTime}`),
    schoolIsolation("time_slots"),
  ],
).enableRLS();

export const courseAllowedSlots = pgTable(
  "course_allowed_slots",
  {
    ...schoolColumns(),
    courseId: uuid("course_id").notNull(),
    slotId: uuid("slot_id").notNull(),
  },
  (table) => [
    unique("course_allowed_slots_school_id_id").on(table.schoolId, table.id),
    unique("course_allowed_slots_pair").on(table.schoolId, table.courseId, table.slotId),
    foreignKey({
      columns: [table.schoolId, table.courseId],
      foreignColumns: [courses.schoolId, courses.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.schoolId, table.slotId],
      foreignColumns: [timeSlots.schoolId, timeSlots.id],
    }).onDelete("restrict"),
    schoolIsolation("course_allowed_slots"),
  ],
).enableRLS();

export const courseExceptions = pgTable(
  "course_exceptions",
  {
    ...schoolColumns(),
    courseId: uuid("course_id").notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    weekdays: integer("weekdays").array().notNull().default([]),
    slotIds: uuid("slot_ids").array().notNull().default([]),
  },
  (table) => [
    unique("course_exceptions_school_id_id").on(table.schoolId, table.id),
    foreignKey({
      columns: [table.schoolId, table.courseId],
      foreignColumns: [courses.schoolId, courses.id],
    }).onDelete("restrict"),
    schoolIsolation("course_exceptions"),
  ],
).enableRLS();

export const coursePreferredTeachers = pgTable(
  "course_preferred_teachers",
  {
    ...schoolColumns(),
    courseId: uuid("course_id").notNull(),
    teacherId: uuid("teacher_id").notNull(),
  },
  (table) => [
    unique("course_preferred_teachers_school_id_id").on(table.schoolId, table.id),
    unique("course_preferred_teachers_pair").on(table.schoolId, table.courseId, table.teacherId),
    foreignKey({
      columns: [table.schoolId, table.courseId],
      foreignColumns: [courses.schoolId, courses.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.schoolId, table.teacherId],
      foreignColumns: [teachers.schoolId, teachers.id],
    }).onDelete("restrict"),
    schoolIsolation("course_preferred_teachers"),
  ],
).enableRLS();

export const schoolSettings = pgTable(
  "school_settings",
  {
    schoolId: uuid("school_id").primaryKey(),
    closedWeekdays: integer("closed_weekdays").array().notNull().default([]),
    maxTeachingDaysPerWeek: integer("max_teaching_days_per_week").notNull(),
    holidaysChecked: boolean("holidays_checked").notNull().default(false),
  },
  (table) => [
    foreignKey({ columns: [table.schoolId], foreignColumns: [schools.id] }),
    positive("school_settings_days_positive", table.maxTeachingDaysPerWeek),
    schoolIsolation("school_settings"),
  ],
).enableRLS();

export const holidayYears = pgTable(
  "holiday_years",
  {
    ...schoolColumns(),
    region: text("region").notNull(),
    year: integer("year").notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    confirmedBy: text("confirmed_by"),
  },
  (table) => [
    unique("holiday_years_school_id_id").on(table.schoolId, table.id),
    unique("holiday_years_school_region_year").on(table.schoolId, table.region, table.year),
    foreignKey({ columns: [table.schoolId], foreignColumns: [schools.id] }),
    foreignKey({ columns: [table.confirmedBy], foreignColumns: [users.id] }),
    schoolIsolation("holiday_years"),
  ],
).enableRLS();

export const holidays = pgTable(
  "holidays",
  {
    ...schoolColumns(),
    date: date("date", { mode: "string" }).notNull(),
    name: text("name").notNull(),
    region: text("region").notNull(),
    status: holidayStatus("status").notNull(),
    confirmed: boolean("confirmed").notNull().default(false),
  },
  (table) => [
    unique("holidays_school_id_id").on(table.schoolId, table.id),
    unique("holidays_school_date_name").on(table.schoolId, table.date, table.name),
    foreignKey({ columns: [table.schoolId], foreignColumns: [schools.id] }),
    schoolIsolation("holidays"),
  ],
).enableRLS();

export const batches = pgTable(
  "batches",
  {
    ...schoolColumns(),
    code: text("code").notNull(),
    courseId: uuid("course_id").notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    totalSessions: integer("total_sessions").notNull(),
    expectedStudents: integer("expected_students").notNull(),
    minimumStudents: integer("minimum_students").notNull(),
    status: batchStatus("status").notNull().default("planned"),
    active: boolean("active").notNull().default(true),
  },
  (table) => [
    unique("batches_school_id_id").on(table.schoolId, table.id),
    unique("batches_school_code").on(table.schoolId, table.code),
    foreignKey({
      columns: [table.schoolId, table.courseId],
      foreignColumns: [courses.schoolId, courses.id],
    }).onDelete("restrict"),
    positive("batches_sessions_positive", table.totalSessions),
    check("batches_students_positive", sql`${table.expectedStudents} > 0 and ${table.minimumStudents} > 0`),
    check("batches_end_on_or_after_start", sql`${table.endDate} >= ${table.startDate}`),
    schoolIsolation("batches"),
  ],
).enableRLS();

export const enrollments = pgTable(
  "enrollments",
  {
    ...schoolColumns(),
    batchId: uuid("batch_id").notNull(),
    studentUserId: text("student_user_id").notNull(),
  },
  (table) => [
    unique("enrollments_school_id_id").on(table.schoolId, table.id),
    unique("enrollments_school_batch_student").on(table.schoolId, table.batchId, table.studentUserId),
    foreignKey({
      columns: [table.schoolId, table.batchId],
      foreignColumns: [batches.schoolId, batches.id],
    }).onDelete("restrict"),
    foreignKey({ columns: [table.studentUserId], foreignColumns: [users.id] }),
    schoolIsolation("enrollments"),
  ],
).enableRLS();

export const timetableVersions = pgTable(
  "timetable_versions",
  {
    ...schoolColumns(),
    name: text("name").notNull(),
    status: versionStatus("status").notNull().default("draft"),
    createdBy: text("created_by").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (table) => [
    unique("timetable_versions_school_id_id").on(table.schoolId, table.id),
    foreignKey({ columns: [table.schoolId], foreignColumns: [schools.id] }),
    foreignKey({ columns: [table.createdBy], foreignColumns: [users.id] }),
    uniqueIndex("timetable_versions_one_published")
      .on(table.schoolId)
      .where(sql`${table.status} = 'published'`),
    schoolIsolation("timetable_versions"),
  ],
).enableRLS();

export const placements = pgTable(
  "placements",
  {
    ...schoolColumns(),
    versionId: uuid("version_id").notNull(),
    batchId: uuid("batch_id").notNull(),
    teacherId: uuid("teacher_id"),
    roomId: uuid("room_id"),
    slotId: uuid("slot_id"),
    weekdays: integer("weekdays").array().notNull().default([]),
    locked: boolean("locked").notNull().default(false),
    unplacedReason: text("unplaced_reason"),
  },
  (table) => [
    unique("placements_school_id_id").on(table.schoolId, table.id),
    unique("placements_version_batch").on(table.schoolId, table.versionId, table.batchId),
    foreignKey({
      columns: [table.schoolId, table.versionId],
      foreignColumns: [timetableVersions.schoolId, timetableVersions.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.schoolId, table.batchId],
      foreignColumns: [batches.schoolId, batches.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.schoolId, table.teacherId],
      foreignColumns: [teachers.schoolId, teachers.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.schoolId, table.roomId],
      foreignColumns: [rooms.schoolId, rooms.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.schoolId, table.slotId],
      foreignColumns: [timeSlots.schoolId, timeSlots.id],
    }).onDelete("restrict"),
    schoolIsolation("placements"),
  ],
).enableRLS();

export const sessions = pgTable(
  "sessions",
  {
    ...schoolColumns(),
    versionId: uuid("version_id").notNull(),
    batchId: uuid("batch_id").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    slotId: uuid("slot_id"),
    teacherId: uuid("teacher_id"),
    roomId: uuid("room_id"),
    status: sessionStatus("status").notNull().default("planned"),
    movedFromDate: date("moved_from_date", { mode: "string" }),
  },
  (table) => [
    unique("sessions_school_id_id").on(table.schoolId, table.id),
    foreignKey({
      columns: [table.schoolId, table.versionId],
      foreignColumns: [timetableVersions.schoolId, timetableVersions.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.schoolId, table.batchId],
      foreignColumns: [batches.schoolId, batches.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.schoolId, table.slotId],
      foreignColumns: [timeSlots.schoolId, timeSlots.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.schoolId, table.teacherId],
      foreignColumns: [teachers.schoolId, teachers.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.schoolId, table.roomId],
      foreignColumns: [rooms.schoolId, rooms.id],
    }).onDelete("restrict"),
    uniqueIndex("sessions_teacher_planned")
      .on(table.versionId, table.teacherId, table.date, table.slotId)
      .where(sql`${table.status} = 'planned' and ${table.teacherId} is not null and ${table.slotId} is not null`),
    uniqueIndex("sessions_room_planned")
      .on(table.versionId, table.roomId, table.date, table.slotId)
      .where(sql`${table.status} = 'planned' and ${table.roomId} is not null and ${table.slotId} is not null`),
    schoolIsolation("sessions"),
  ],
).enableRLS();

export const holidaySessionMoves = pgTable(
  "holiday_session_moves",
  {
    ...schoolColumns(),
    sessionId: uuid("session_id").notNull(),
    fromDate: date("from_date", { mode: "string" }).notNull(),
    suggestedDate: date("suggested_date", { mode: "string" }).notNull(),
    holidayDate: date("holiday_date", { mode: "string" }).notNull(),
  },
  (table) => [
    unique("holiday_session_moves_school_id_id").on(table.schoolId, table.id),
    unique("holiday_session_moves_session").on(table.schoolId, table.sessionId),
    foreignKey({ columns: [table.schoolId], foreignColumns: [schools.id] }),
    foreignKey({
      columns: [table.schoolId, table.sessionId],
      foreignColumns: [sessions.schoolId, sessions.id],
    }).onDelete("cascade"),
    schoolIsolation("holiday_session_moves"),
  ],
).enableRLS();

export const availabilityRequests = pgTable(
  "availability_requests",
  {
    ...schoolColumns(),
    teacherId: uuid("teacher_id").notNull(),
    requestedWeekdays: integer("requested_weekdays").array().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("availability_requests_school_id_id").on(table.schoolId, table.id),
    unique("availability_requests_teacher").on(table.schoolId, table.teacherId),
    foreignKey({ columns: [table.schoolId], foreignColumns: [schools.id] }),
    foreignKey({
      columns: [table.schoolId, table.teacherId],
      foreignColumns: [teachers.schoolId, teachers.id],
    }).onDelete("restrict"),
    schoolIsolation("availability_requests"),
  ],
).enableRLS();

export const timetableJobs = pgTable(
  "timetable_jobs",
  {
    ...schoolColumns(),
    status: jobStatus("status").notNull().default("waiting"),
    settings: jsonb("settings").notNull(),
    result: jsonb("result"),
    attempts: integer("attempts").notNull().default(0),
    errorMessage: text("error_message"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
  },
  (table) => [
    unique("timetable_jobs_school_id_id").on(table.schoolId, table.id),
    uniqueIndex("timetable_jobs_one_active")
      .on(table.schoolId)
      .where(sql`${table.status} in ('waiting', 'running')`),
    foreignKey({ columns: [table.schoolId], foreignColumns: [schools.id] }),
    foreignKey({ columns: [table.createdBy], foreignColumns: [users.id] }),
    schoolIsolation("timetable_jobs"),
  ],
).enableRLS();

export const auditLog = pgTable(
  "audit_log",
  {
    ...schoolColumns(),
    actorUserId: text("actor_user_id"),
    action: text("action").notNull(),
    subject: text("subject").notNull(),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("audit_log_school_id_id").on(table.schoolId, table.id),
    foreignKey({ columns: [table.schoolId], foreignColumns: [schools.id] }),
    foreignKey({ columns: [table.actorUserId], foreignColumns: [users.id] }),
    schoolIsolation("audit_log"),
  ],
).enableRLS();

export const invites = pgTable(
  "invites",
  {
    ...schoolColumns(),
    userId: text("user_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (table) => [
    unique("invites_school_id_id").on(table.schoolId, table.id),
    foreignKey({ columns: [table.schoolId], foreignColumns: [schools.id] }),
    foreignKey({ columns: [table.userId], foreignColumns: [users.id] }),
    schoolIsolation("invites"),
  ],
).enableRLS();

export const schoolRequestLog = pgTable("school_request_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
