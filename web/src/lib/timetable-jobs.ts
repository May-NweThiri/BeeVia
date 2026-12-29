import "server-only";
import type { Actor } from "./access";
import { canWrite } from "./access";
import { pool } from "./db";
import { withSchool } from "acadehive-db";

export class JobError extends Error {}

export type JobStatus = "waiting" | "running" | "finished" | "failed" | "cancelled";

export type TimetableJob = {
  id: string;
  status: JobStatus;
  result: {
    placed: number;
    total: number;
    summary: string;
    unplaced: { batchId: string; code: string; reason: string }[];
    changes: string[];
    versionId: string;
  } | null;
  errorMessage: string | null;
};

function refuse(message: string): never {
  throw new JobError(message);
}

function requireAdminWrite(actor: Actor) {
  if (actor.role !== "admin" || !actor.schoolId) refuse("You cannot change this school.");
  if (!canWrite(actor)) refuse("This school is paused. You can read, but you cannot make changes.");
}

export function jobSentence(status: JobStatus | null) {
  if (status === "waiting") return "The timetable is waiting to be built.";
  if (status === "running") return "The timetable is being built. You can keep working.";
  if (status === "finished") return "The timetable is ready.";
  if (status === "failed") return "The timetable could not be built.";
  if (status === "cancelled") return "Building the timetable was cancelled.";
  return null;
}

export async function readLatestJob(actor: Actor & { schoolId: string }) {
  return withSchool(pool, actor.schoolId, async (client) => {
    const result = await client.query<{
      id: string;
      status: JobStatus;
      result: TimetableJob["result"];
      error_message: string | null;
    }>(
      `select id, status, result, error_message from timetable_jobs
       where school_id = $1 order by created_at desc limit 1`,
      [actor.schoolId],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      status: row.status,
      result: row.result,
      errorMessage: row.error_message,
    } satisfies TimetableJob;
  });
}

export async function startBuildJob(actor: Actor) {
  requireAdminWrite(actor);
  return withSchool(pool, actor.schoolId!, async (client) => {
    const active = await client.query(
      `select 1 from timetable_jobs where school_id = $1 and status in ('waiting', 'running')`,
      [actor.schoolId],
    );
    if (active.rowCount) refuse("A timetable is already being built.");
    const inserted = await client.query<{ id: string }>(
      `insert into timetable_jobs (school_id, status, settings, created_by)
       values ($1, 'waiting', $2, $3) returning id`,
      [actor.schoolId, { timeLimitSeconds: 300 }, actor.userId],
    );
    await client.query(
      `insert into audit_log (school_id, actor_user_id, action, subject) values ($1, $2, 'add', $3)`,
      [actor.schoolId, actor.userId, `timetable job ${inserted.rows[0].id}`],
    );
    return inserted.rows[0].id;
  }, actor.userId);
}

export async function cancelBuildJob(actor: Actor) {
  requireAdminWrite(actor);
  return withSchool(pool, actor.schoolId!, async (client) => {
    const updated = await client.query(
      `update timetable_jobs set status = 'cancelled', finished_at = now()
       where school_id = $1 and status in ('waiting', 'running')`,
      [actor.schoolId],
    );
    if (!updated.rowCount) refuse("There is no timetable being built.");
    await client.query(
      `insert into audit_log (school_id, actor_user_id, action, subject) values ($1, $2, 'save', 'cancel timetable job')`,
      [actor.schoolId, actor.userId],
    );
  }, actor.userId);
}

export async function setPlacementLock(actor: Actor, batchId: string, locked: boolean) {
  requireAdminWrite(actor);
  return withSchool(pool, actor.schoolId!, async (client) => {
    const draft = await client.query<{ id: string }>(
      `select id from timetable_versions where school_id = $1 and status = 'draft'`,
      [actor.schoolId],
    );
    if (!draft.rowCount) refuse("Start a draft to lock a class.");
    const updated = await client.query(
      `update placements set locked = $1 where school_id = $2 and version_id = $3 and batch_id = $4`,
      [locked, actor.schoolId, draft.rows[0].id, batchId],
    );
    if (updated.rowCount !== 1) refuse("You cannot change this school.");
  }, actor.userId);
}
