CREATE TABLE "holiday_session_moves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"from_date" date NOT NULL,
	"suggested_date" date NOT NULL,
	"holiday_date" date NOT NULL,
	CONSTRAINT "holiday_session_moves_school_id_id" UNIQUE("school_id","id"),
	CONSTRAINT "holiday_session_moves_session" UNIQUE("school_id","session_id")
);
--> statement-breakpoint
ALTER TABLE "holiday_session_moves" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "holidays" DROP CONSTRAINT "holidays_school_date";--> statement-breakpoint
ALTER TABLE "holiday_session_moves" ADD CONSTRAINT "holiday_session_moves_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holiday_session_moves" ADD CONSTRAINT "holiday_session_moves_school_id_session_id_sessions_school_id_id_fk" FOREIGN KEY ("school_id","session_id") REFERENCES "public"."sessions"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_school_date_name" UNIQUE("school_id","date","name");--> statement-breakpoint
CREATE POLICY "holiday_session_moves_school_isolation" ON "holiday_session_moves" AS PERMISSIVE FOR ALL TO public USING (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid) WITH CHECK (school_id = nullif(current_setting('app.current_school_id', true), '')::uuid);