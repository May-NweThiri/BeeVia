ALTER TABLE "batches" ADD COLUMN "end_date" date;--> statement-breakpoint
UPDATE "batches" SET "end_date" = COALESCE((SELECT max("sessions"."date") FROM "sessions" WHERE "sessions"."batch_id" = "batches"."id"), "batches"."start_date");--> statement-breakpoint
ALTER TABLE "batches" ALTER COLUMN "end_date" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_end_on_or_after_start" CHECK ("batches"."end_date" >= "batches"."start_date");
