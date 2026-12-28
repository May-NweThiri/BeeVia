CREATE TYPE "public"."timetable_job_status" AS ENUM('waiting', 'running', 'finished', 'failed', 'cancelled');--> statement-breakpoint
CREATE TABLE "course_allowed_slots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"slot_id" uuid NOT NULL,
	CONSTRAINT "course_allowed_slots_school_id_id" UNIQUE("school_id","id"),
	CONSTRAINT "course_allowed_slots_pair" UNIQUE("school_id","course_id","slot_id")
);
--> statement-breakpoint
ALTER TABLE "course_allowed_slots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "course_exceptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"end_date" date NOT NULL,
	"weekdays" integer[] DEFAULT '{}' NOT NULL,
	"slot_ids" uuid[] DEFAULT '{}' NOT NULL,
	CONSTRAINT "course_exceptions_school_id_id" UNIQUE("school_id","id")
);
--> statement-breakpoint
ALTER TABLE "course_exceptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "course_preferred_teachers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"teacher_id" uuid NOT NULL,
	CONSTRAINT "course_preferred_teachers_school_id_id" UNIQUE("school_id","id"),
	CONSTRAINT "course_preferred_teachers_pair" UNIQUE("school_id","course_id","teacher_id")
);
--> statement-breakpoint
ALTER TABLE "course_preferred_teachers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "timetable_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"status" timetable_job_status DEFAULT 'waiting' NOT NULL,
	"settings" jsonb NOT NULL,
	"result" jsonb,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error_message" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"heartbeat_at" timestamp with time zone,
	CONSTRAINT "timetable_jobs_school_id_id" UNIQUE("school_id","id")
);
--> statement-breakpoint
ALTER TABLE "timetable_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "allowed_weekdays" integer[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "time_options_per_month" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "course_allowed_slots" ADD CONSTRAINT "course_allowed_slots_school_id_course_id_courses_school_id_id_fk" FOREIGN KEY ("school_id","course_id") REFERENCES "public"."courses"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_allowed_slots" ADD CONSTRAINT "course_allowed_slots_school_id_slot_id_time_slots_school_id_id_fk" FOREIGN KEY ("school_id","slot_id") REFERENCES "public"."time_slots"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_exceptions" ADD CONSTRAINT "course_exceptions_school_id_course_id_courses_school_id_id_fk" FOREIGN KEY ("school_id","course_id") REFERENCES "public"."courses"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_preferred_teachers" ADD CONSTRAINT "course_preferred_teachers_school_id_course_id_courses_school_id_id_fk" FOREIGN KEY ("school_id","course_id") REFERENCES "public"."courses"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_preferred_teachers" ADD CONSTRAINT "course_preferred_teachers_school_id_teacher_id_teachers_school_id_id_fk" FOREIGN KEY ("school_id","teacher_id") REFERENCES "public"."teachers"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timetable_jobs" ADD CONSTRAINT "timetable_jobs_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timetable_jobs" ADD CONSTRAINT "timetable_jobs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "timetable_jobs_one_active" ON "timetable_jobs" USING btree ("school_id") WHERE "timetable_jobs"."status" in ('waiting', 'running');--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_time_options_positive" CHECK ("courses"."time_options_per_month" > 0);--> statement-breakpoint
CREATE POLICY "course_allowed_slots_school_isolation" ON "course_allowed_slots" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "course_exceptions_school_isolation" ON "course_exceptions" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "course_preferred_teachers_school_isolation" ON "course_preferred_teachers" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "timetable_jobs_school_isolation" ON "timetable_jobs" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);