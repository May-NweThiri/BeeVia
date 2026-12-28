import "server-only";
import { withSchool, withUser } from "acadehive-db";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";
import { pool } from "./db";

export type Role = "admin" | "teacher" | "student";
export type SchoolStatus = "waiting" | "active" | "paused";

export type Membership = {
  schoolId: string;
  schoolName: string;
  status: SchoolStatus;
  role: Role;
};

export type Actor = {
  userId: string;
  name: string;
  email: string;
  isPlatformOwner: boolean;
  sessionId: string;
  schoolId: string | null;
  schoolName: string | null;
  schoolStatus: SchoolStatus | null;
  role: Role | null;
  memberships: Membership[];
};

async function membershipsFor(userId: string) {
  return withUser(pool, userId, async (client) => {
    const result = await client.query<Membership>(
      `select m.school_id as "schoolId", s.name as "schoolName", s.status, m.role
       from memberships m
       join schools s on s.id = m.school_id
       where m.user_id = $1 and m.active = true
       order by s.name`,
      [userId],
    );
    return result.rows;
  });
}

export async function actorFromUserId(
  userId: string,
  sessionId: string,
  currentSchoolId: string | null,
): Promise<Actor | null> {
  const user = await pool.query<{
    name: string;
    email: string;
    is_platform_owner: boolean;
  }>(`select name, email, is_platform_owner from users where id = $1`, [userId]);
  const row = user.rows[0];
  if (!row) return null;

  const memberships = await membershipsFor(userId);
  const usable = memberships.filter((item) => item.status === "active" || item.status === "paused");
  const current =
    usable.find((item) => item.schoolId === currentSchoolId) ?? (usable.length === 1 ? usable[0] : null);

  return {
    userId,
    name: row.name,
    email: row.email,
    isPlatformOwner: row.is_platform_owner,
    sessionId,
    schoolId: current?.schoolId ?? null,
    schoolName: current?.schoolName ?? null,
    schoolStatus: current?.status ?? null,
    role: current?.role ?? null,
    memberships: usable,
  };
}

export const getActor = cache(async (): Promise<Actor | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  return actorFromUserId(session.user.id, session.session.id, session.session.currentSchoolId ?? null);
});

export function firstPage(actor: Actor) {
  if (actor.isPlatformOwner && actor.memberships.length === 0) return "/platform";
  if (actor.memberships.length > 1 && !actor.schoolId) return "/choose-school";
  if (actor.role === "teacher") return "/me";
  if (actor.role === "student") return "/my-class";
  if (actor.role === "admin") return "/today";
  if (actor.isPlatformOwner) return "/platform";
  return "/login";
}

export async function homePage(actor: Actor) {
  const next = firstPage(actor);
  if (next !== "/today" || !actor.schoolId) return next;
  const { schoolNeedsGuide } = await import("./setup-read");
  return (await schoolNeedsGuide(actor)) ? "/setup" : "/today";
}

export async function requireLogin() {
  const actor = await getActor();
  if (!actor) redirect("/login");
  return actor;
}

export async function requireSchool() {
  const actor = await requireLogin();
  if (actor.memberships.length > 1 && !actor.schoolId) redirect("/choose-school");
  if (!actor.schoolId || !actor.role) {
    if (actor.isPlatformOwner) redirect("/platform");
    redirect("/login");
  }
  return actor as Actor & { schoolId: string; role: Role; schoolName: string; schoolStatus: SchoolStatus };
}

export async function requireAdmin() {
  const actor = await requireSchool();
  if (actor.role !== "admin") return { actor, allowed: false as const };
  return { actor, allowed: true as const };
}

export async function requireTeacher() {
  const actor = await requireSchool();
  if (actor.role !== "teacher") return { actor, allowed: false as const };
  return { actor, allowed: true as const };
}

export async function requireStudent() {
  const actor = await requireSchool();
  if (actor.role !== "student") return { actor, allowed: false as const };
  return { actor, allowed: true as const };
}

export async function requirePlatformOwner() {
  const actor = await requireLogin();
  if (!actor.isPlatformOwner) return { actor, allowed: false as const };
  return { actor, allowed: true as const };
}

export function canWrite(actor: { schoolStatus: SchoolStatus | null }) {
  return actor.schoolStatus === "active";
}

export async function withActorSchool<T>(
  actor: { schoolId: string; userId: string },
  work: Parameters<typeof withSchool<T>>[2],
) {
  return withSchool(pool, actor.schoolId, work, actor.userId);
}
