CREATE TYPE "public"."batch_status" AS ENUM('planned', 'running', 'finished', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."holiday_status" AS ENUM('confirmed', 'estimated', 'school_closing_day');--> statement-breakpoint
CREATE TYPE "public"."membership_role" AS ENUM('admin', 'teacher', 'student');--> statement-breakpoint
CREATE TYPE "public"."school_status" AS ENUM('waiting', 'active', 'paused');--> statement-breakpoint
CREATE TYPE "public"."session_status" AS ENUM('planned', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."timetable_version_status" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"id_token" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_sessions_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"display_region" text,
	"is_platform_owner" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"actor_user_id" text,
	"action" text NOT NULL,
	"subject" text NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_log_school_id_id" UNIQUE("school_id","id")
);
--> statement-breakpoint
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"code" text NOT NULL,
	"course_id" uuid NOT NULL,
	"start_date" date NOT NULL,
	"total_sessions" integer NOT NULL,
	"expected_students" integer NOT NULL,
	"minimum_students" integer NOT NULL,
	"status" "batch_status" DEFAULT 'planned' NOT NULL,
	CONSTRAINT "batches_school_id_id" UNIQUE("school_id","id"),
	CONSTRAINT "batches_school_code" UNIQUE("school_id","code"),
	CONSTRAINT "batches_sessions_positive" CHECK ("batches"."total_sessions" > 0),
	CONSTRAINT "batches_students_positive" CHECK ("batches"."expected_students" > 0 and "batches"."minimum_students" > 0)
);
--> statement-breakpoint
ALTER TABLE "batches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "courses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"name" text NOT NULL,
	"weeks" integer NOT NULL,
	"sessions_per_week" integer NOT NULL,
	"background_colour" text NOT NULL,
	"text_colour" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "courses_school_id_id" UNIQUE("school_id","id"),
	CONSTRAINT "courses_weeks_positive" CHECK ("courses"."weeks" > 0),
	CONSTRAINT "courses_sessions_positive" CHECK ("courses"."sessions_per_week" > 0)
);
--> statement-breakpoint
ALTER TABLE "courses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "enrollments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"student_user_id" text NOT NULL,
	CONSTRAINT "enrollments_school_id_id" UNIQUE("school_id","id"),
	CONSTRAINT "enrollments_school_batch_student" UNIQUE("school_id","batch_id","student_user_id")
);
--> statement-breakpoint
ALTER TABLE "enrollments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "holiday_years" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"region" text NOT NULL,
	"year" integer NOT NULL,
	"confirmed_at" timestamp with time zone,
	"confirmed_by" text,
	CONSTRAINT "holiday_years_school_id_id" UNIQUE("school_id","id"),
	CONSTRAINT "holiday_years_school_region_year" UNIQUE("school_id","region","year")
);
--> statement-breakpoint
ALTER TABLE "holiday_years" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "holidays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"date" date NOT NULL,
	"name" text NOT NULL,
	"region" text NOT NULL,
	"status" "holiday_status" NOT NULL,
	CONSTRAINT "holidays_school_id_id" UNIQUE("school_id","id"),
	CONSTRAINT "holidays_school_date" UNIQUE("school_id","date")
);
--> statement-breakpoint
ALTER TABLE "holidays" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" "membership_role" NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "memberships_school_id_id" UNIQUE("school_id","id"),
	CONSTRAINT "memberships_school_user" UNIQUE("school_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "placements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"teacher_id" uuid,
	"room_id" uuid,
	"slot_id" uuid,
	"weekdays" integer[] DEFAULT '{}' NOT NULL,
	"locked" boolean DEFAULT false NOT NULL,
	"unplaced_reason" text,
	CONSTRAINT "placements_school_id_id" UNIQUE("school_id","id"),
	CONSTRAINT "placements_version_batch" UNIQUE("school_id","version_id","batch_id")
);
--> statement-breakpoint
ALTER TABLE "placements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rooms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"name" text NOT NULL,
	"seats" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "rooms_school_id_id" UNIQUE("school_id","id"),
	CONSTRAINT "rooms_school_number" UNIQUE("school_id","number"),
	CONSTRAINT "rooms_seats_positive" CHECK ("rooms"."seats" > 0)
);
--> statement-breakpoint
ALTER TABLE "rooms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "school_settings" (
	"school_id" uuid PRIMARY KEY NOT NULL,
	"closed_weekdays" integer[] DEFAULT '{}' NOT NULL,
	"max_teaching_days_per_week" integer NOT NULL,
	CONSTRAINT "school_settings_days_positive" CHECK ("school_settings"."max_teaching_days_per_week" > 0)
);
--> statement-breakpoint
ALTER TABLE "school_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "schools" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"short_name" text NOT NULL,
	"time_zone" text NOT NULL,
	"region" text NOT NULL,
	"status" "school_status" DEFAULT 'waiting' NOT NULL,
	CONSTRAINT "schools_short_name_unique" UNIQUE("short_name")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"date" date NOT NULL,
	"slot_id" uuid,
	"teacher_id" uuid,
	"room_id" uuid,
	"status" "session_status" DEFAULT 'planned' NOT NULL,
	"moved_from_date" date,
	CONSTRAINT "sessions_school_id_id" UNIQUE("school_id","id")
);
--> statement-breakpoint
ALTER TABLE "sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "teacher_availability" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"teacher_id" uuid NOT NULL,
	"weekday" integer NOT NULL,
	CONSTRAINT "teacher_availability_school_id_id" UNIQUE("school_id","id"),
	CONSTRAINT "teacher_availability_day" UNIQUE("school_id","teacher_id","weekday"),
	CONSTRAINT "teacher_availability_weekday" CHECK ("teacher_availability"."weekday" between 1 and 7)
);
--> statement-breakpoint
ALTER TABLE "teacher_availability" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "teacher_courses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"teacher_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	CONSTRAINT "teacher_courses_school_id_id" UNIQUE("school_id","id"),
	CONSTRAINT "teacher_courses_pair" UNIQUE("school_id","teacher_id","course_id")
);
--> statement-breakpoint
ALTER TABLE "teacher_courses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "teachers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"name" text NOT NULL,
	"user_id" text,
	"weekly_hour_limit" numeric(5, 2) NOT NULL,
	"can_teach_evenings" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "teachers_school_id_id" UNIQUE("school_id","id"),
	CONSTRAINT "teachers_hour_limit_positive" CHECK ("teachers"."weekly_hour_limit" > 0)
);
--> statement-breakpoint
ALTER TABLE "teachers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "time_slots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"start_time" time NOT NULL,
	"end_time" time NOT NULL,
	"is_evening" boolean DEFAULT false NOT NULL,
	"sort_order" integer NOT NULL,
	CONSTRAINT "time_slots_school_id_id" UNIQUE("school_id","id"),
	CONSTRAINT "time_slots_school_order" UNIQUE("school_id","sort_order"),
	CONSTRAINT "time_slots_end_after_start" CHECK ("time_slots"."end_time" > "time_slots"."start_time")
);
--> statement-breakpoint
ALTER TABLE "time_slots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "timetable_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"name" text NOT NULL,
	"status" timetable_version_status DEFAULT 'draft' NOT NULL,
	"created_by" text NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "timetable_versions_school_id_id" UNIQUE("school_id","id")
);
--> statement-breakpoint
ALTER TABLE "timetable_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_school_id_course_id_courses_school_id_id_fk" FOREIGN KEY ("school_id","course_id") REFERENCES "public"."courses"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_school_id_batch_id_batches_school_id_id_fk" FOREIGN KEY ("school_id","batch_id") REFERENCES "public"."batches"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_student_user_id_users_id_fk" FOREIGN KEY ("student_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holiday_years" ADD CONSTRAINT "holiday_years_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holiday_years" ADD CONSTRAINT "holiday_years_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_school_id_version_id_timetable_versions_school_id_id_fk" FOREIGN KEY ("school_id","version_id") REFERENCES "public"."timetable_versions"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_school_id_batch_id_batches_school_id_id_fk" FOREIGN KEY ("school_id","batch_id") REFERENCES "public"."batches"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_school_id_teacher_id_teachers_school_id_id_fk" FOREIGN KEY ("school_id","teacher_id") REFERENCES "public"."teachers"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_school_id_room_id_rooms_school_id_id_fk" FOREIGN KEY ("school_id","room_id") REFERENCES "public"."rooms"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_school_id_slot_id_time_slots_school_id_id_fk" FOREIGN KEY ("school_id","slot_id") REFERENCES "public"."time_slots"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_settings" ADD CONSTRAINT "school_settings_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_school_id_version_id_timetable_versions_school_id_id_fk" FOREIGN KEY ("school_id","version_id") REFERENCES "public"."timetable_versions"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_school_id_batch_id_batches_school_id_id_fk" FOREIGN KEY ("school_id","batch_id") REFERENCES "public"."batches"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_school_id_slot_id_time_slots_school_id_id_fk" FOREIGN KEY ("school_id","slot_id") REFERENCES "public"."time_slots"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_school_id_teacher_id_teachers_school_id_id_fk" FOREIGN KEY ("school_id","teacher_id") REFERENCES "public"."teachers"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_school_id_room_id_rooms_school_id_id_fk" FOREIGN KEY ("school_id","room_id") REFERENCES "public"."rooms"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_availability" ADD CONSTRAINT "teacher_availability_school_id_teacher_id_teachers_school_id_id_fk" FOREIGN KEY ("school_id","teacher_id") REFERENCES "public"."teachers"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_courses" ADD CONSTRAINT "teacher_courses_school_id_teacher_id_teachers_school_id_id_fk" FOREIGN KEY ("school_id","teacher_id") REFERENCES "public"."teachers"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_courses" ADD CONSTRAINT "teacher_courses_school_id_course_id_courses_school_id_id_fk" FOREIGN KEY ("school_id","course_id") REFERENCES "public"."courses"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teachers" ADD CONSTRAINT "teachers_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teachers" ADD CONSTRAINT "teachers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_slots" ADD CONSTRAINT "time_slots_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timetable_versions" ADD CONSTRAINT "timetable_versions_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timetable_versions" ADD CONSTRAINT "timetable_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_teacher_planned" ON "sessions" USING btree ("version_id","teacher_id","date","slot_id") WHERE "sessions"."status" = 'planned' and "sessions"."teacher_id" is not null and "sessions"."slot_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_room_planned" ON "sessions" USING btree ("version_id","room_id","date","slot_id") WHERE "sessions"."status" = 'planned' and "sessions"."room_id" is not null and "sessions"."slot_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "timetable_versions_one_published" ON "timetable_versions" USING btree ("school_id") WHERE "timetable_versions"."status" = 'published';--> statement-breakpoint
CREATE POLICY "audit_log_school_isolation" ON "audit_log" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "batches_school_isolation" ON "batches" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "courses_school_isolation" ON "courses" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "enrollments_school_isolation" ON "enrollments" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "holiday_years_school_isolation" ON "holiday_years" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "holidays_school_isolation" ON "holidays" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "memberships_school_isolation" ON "memberships" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "placements_school_isolation" ON "placements" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "rooms_school_isolation" ON "rooms" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "school_settings_school_isolation" ON "school_settings" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "sessions_school_isolation" ON "sessions" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "teacher_availability_school_isolation" ON "teacher_availability" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "teacher_courses_school_isolation" ON "teacher_courses" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "teachers_school_isolation" ON "teachers" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "time_slots_school_isolation" ON "time_slots" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "timetable_versions_school_isolation" ON "timetable_versions" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);