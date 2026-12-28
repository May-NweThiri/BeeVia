ALTER TABLE "batches" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "school_settings" ADD COLUMN "holidays_checked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "time_slots" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_school_name" UNIQUE("school_id","name");--> statement-breakpoint
ALTER TABLE "teachers" ADD CONSTRAINT "teachers_school_name" UNIQUE("school_id","name");