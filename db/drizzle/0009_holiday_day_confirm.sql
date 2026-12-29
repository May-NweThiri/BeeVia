ALTER TABLE "holidays" ADD COLUMN "confirmed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "holidays" AS h
SET "confirmed" = true
FROM "holiday_years" AS y
WHERE y."school_id" = h."school_id"
  AND y."region" = h."region"
  AND y."year" = extract(year from h."date")::int
  AND y."confirmed_at" IS NOT NULL;