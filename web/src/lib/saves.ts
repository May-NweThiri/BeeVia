import "server-only";
import { hashPassword } from "better-auth/crypto";
import { randomUUID } from "node:crypto";
import { canWrite, type Actor, type Role } from "./access";
import { pool } from "./db";
import { hashToken, newInviteToken, shortNameFrom } from "./password";
import { withSchool, withUser } from "acadehive-db";

export class SaveError extends Error {}

function refuse(message: string): never {
  throw new SaveError(message);
}

export async function saveMaxTeachingDays(actor: Actor, days: number) {
  if (actor.role !== "admin" || !actor.schoolId) refuse("You cannot change this school.");
  if (!canWrite(actor)) refuse("This school is paused. You can read, but you cannot make changes.");
  if (!Number.isInteger(days) || days < 1) refuse("Teaching days must be more than zero.");

  await withSchool(pool, actor.schoolId, async (client) => {
    const result = await client.query(
      `update school_settings set max_teaching_days_per_week = $1 where school_id = $2`,
      [days, actor.schoolId],
    );
    if (result.rowCount !== 1) refuse("You cannot change this school.");
  }, actor.userId);
}

export async function updateTeacherName(actor: Actor, teacherId: string, name: string) {
  if (actor.role !== "admin" || !actor.schoolId) refuse("You cannot change this school.");
  if (!canWrite(actor)) refuse("This school is paused. You can read, but you cannot make changes.");
  const trimmed = name.trim();
  if (!trimmed) refuse("Please type a name.");

  await withSchool(pool, actor.schoolId, async (client) => {
    const result = await client.query(
      `update teachers set name = $1 where id = $2 and school_id = $3`,
      [trimmed, teacherId, actor.schoolId],
    );
    if (result.rowCount !== 1) refuse("You cannot change this school.");
  }, actor.userId);
}

export async function readTeacher(actor: Actor, teacherId: string) {
  if (!actor.schoolId) refuse("You cannot open this page.");
  if (actor.role === "student") refuse("You cannot open this page.");
  return withSchool(pool, actor.schoolId, async (client) => {
    const result = await client.query<{ id: string; name: string; user_id: string | null }>(
      `select id, name, user_id from teachers where id = $1 and school_id = $2`,
      [teacherId, actor.schoolId],
    );
    const row = result.rows[0] ?? null;
    if (actor.role === "teacher" && row?.user_id !== actor.userId) return null;
    return row;
  }, actor.userId);
}

export async function readOwnTeacher(actor: Actor) {
  if (actor.role !== "teacher" || !actor.schoolId) refuse("You cannot open this page.");
  return withSchool(pool, actor.schoolId, async (client) => {
    const result = await client.query<{ id: string; name: string }>(
      `select id, name from teachers where user_id = $1 and school_id = $2`,
      [actor.userId, actor.schoolId],
    );
    return result.rows[0] ?? null;
  }, actor.userId);
}

export async function readOwnClass(actor: Actor) {
  if (actor.role !== "student" || !actor.schoolId) refuse("You cannot open this page.");
  return withSchool(pool, actor.schoolId, async (client) => {
    const result = await client.query<{ code: string; course: string }>(
      `select b.code, c.name as course
       from enrollments e
       join batches b on b.id = e.batch_id
       join courses c on c.id = b.course_id
       where e.student_user_id = $1
       order by b.code`,
      [actor.userId],
    );
    return result.rows;
  }, actor.userId);
}

export async function createPerson(
  actor: Actor,
  input: { name: string; email: string; role: Role },
) {
  if (actor.role !== "admin" || !actor.schoolId) refuse("You cannot change this school.");
  if (!canWrite(actor)) refuse("This school is paused. You can read, but you cannot make changes.");
  if (input.role === "admin") refuse("Please choose teacher or student.");
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name || !email) refuse("Please type a name and email.");

  const userId = randomUUID();
  const token = newInviteToken();
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await pool.query(
    `insert into users (id, name, email) values ($1, $2, $3)`,
    [userId, name, email],
  );

  await withSchool(pool, actor.schoolId, async (client) => {
    await client.query(
      `insert into memberships (school_id, user_id, role) values ($1, $2, $3)`,
      [actor.schoolId, userId, input.role],
    );
    if (input.role === "teacher") {
      await client.query(
        `insert into teachers (school_id, name, user_id, weekly_hour_limit) values ($1, $2, $3, 20)`,
        [actor.schoolId, name, userId],
      );
    }
    await client.query(
      `insert into invites (school_id, user_id, token_hash, expires_at) values ($1, $2, $3, $4)`,
      [actor.schoolId, userId, hashToken(token), expires],
    );
  }, actor.userId);

  return `${process.env.BETTER_AUTH_URL}/set-password?token=${token}`;
}

export async function requestSchool(input: {
  name: string;
  region: string;
  timeZone: string;
  contactName: string;
  contactEmail: string;
}) {
  const name = input.name.trim();
  const region = input.region.trim();
  const timeZone = input.timeZone.trim();
  const contactName = input.contactName.trim();
  const contactEmail = input.contactEmail.trim().toLowerCase();
  if (!name || !region || !timeZone || !contactName || !contactEmail) {
    refuse("Please fill in every field.");
  }

  const recent = await pool.query(
    `select count(*)::int as count from school_request_log
     where email = $1 and created_at > now() - interval '1 day'`,
    [contactEmail],
  );
  if ((recent.rows[0]?.count ?? 0) >= 3) {
    refuse("Please wait before sending another request.");
  }

  let shortName = shortNameFrom(name);
  const taken = await pool.query(`select 1 from schools where short_name = $1`, [shortName]);
  if (taken.rowCount) shortName = `${shortName}-${randomUUID().slice(0, 6)}`;

  await pool.query(
    `insert into schools (name, short_name, time_zone, region, status, contact_name, contact_email)
     values ($1, $2, $3, $4, 'waiting', $5, $6)`,
    [name, shortName, timeZone, region, contactName, contactEmail],
  );
  await pool.query(`insert into school_request_log (email) values ($1)`, [contactEmail]);
}

export async function listSchools(actor: Actor) {
  if (!actor.isPlatformOwner) refuse("You cannot open this page.");
  const result = await pool.query<{
    id: string;
    name: string;
    region: string;
    time_zone: string;
    status: string;
    contact_name: string | null;
    contact_email: string | null;
    pending_admin_email: string | null;
  }>(
    `select s.id, s.name, s.region, s.time_zone, s.status, s.contact_name, s.contact_email,
            pending.email as pending_admin_email
     from schools s
     left join lateral (
       select u.email
       from memberships m
       join users u on u.id = m.user_id
       left join accounts a on a.user_id = u.id and a.provider_id = 'credential'
       where m.school_id = s.id and m.role = 'admin' and m.active = true and a.id is null
       limit 1
     ) pending on true
     order by s.name`,
  );
  return result.rows;
}

export async function approveSchool(actor: Actor, schoolId: string, adminName: string, adminEmail: string) {
  if (!actor.isPlatformOwner) refuse("You cannot change schools.");
  const name = adminName.trim();
  const email = adminEmail.trim().toLowerCase();
  if (!name || !email) refuse("Please type the first admin's name and email.");

  const school = await pool.query<{ status: string }>(`select status from schools where id = $1`, [schoolId]);
  if (school.rows[0]?.status !== "waiting") refuse("This school is not waiting.");

  const userId = randomUUID();
  const token = newInviteToken();
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await pool.query(`insert into users (id, name, email) values ($1, $2, $3)`, [userId, name, email]);
  await pool.query(`update schools set status = 'active' where id = $1`, [schoolId]);
  await pool.query(
    `insert into school_settings (school_id, closed_weekdays, max_teaching_days_per_week)
     values ($1, '{}', 5)
     on conflict (school_id) do nothing`,
    [schoolId],
  );

  await withSchool(pool, schoolId, async (client) => {
    await client.query(
      `insert into memberships (school_id, user_id, role) values ($1, $2, 'admin')`,
      [schoolId, userId],
    );
    await client.query(
      `insert into invites (school_id, user_id, token_hash, expires_at) values ($1, $2, $3, $4)`,
      [schoolId, userId, hashToken(token), expires],
    );
  }, actor.userId);

  return `${process.env.BETTER_AUTH_URL}/set-password?token=${token}`;
}

export async function newAdminInvite(actor: Actor, schoolId: string) {
  if (!actor.isPlatformOwner) refuse("You cannot change schools.");
  const admin = await pool.query<{ user_id: string; email: string }>(
    `select u.id as user_id, u.email
     from memberships m
     join users u on u.id = m.user_id
     left join accounts a on a.user_id = u.id and a.provider_id = 'credential'
     where m.school_id = $1 and m.role = 'admin' and m.active = true and a.id is null
     limit 1`,
    [schoolId],
  );
  const row = admin.rows[0];
  if (!row) refuse("This admin already has a password.");

  const token = newInviteToken();
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await withSchool(pool, schoolId, async (client) => {
    await client.query(`update invites set used_at = now() where user_id = $1 and used_at is null`, [row.user_id]);
    await client.query(
      `insert into invites (school_id, user_id, token_hash, expires_at) values ($1, $2, $3, $4)`,
      [schoolId, row.user_id, hashToken(token), expires],
    );
  }, actor.userId);
  return { link: `${process.env.BETTER_AUTH_URL}/set-password?token=${token}`, email: row.email };
}

export async function setSchoolStatus(actor: Actor, schoolId: string, status: "paused" | "active") {
  if (!actor.isPlatformOwner) refuse("You cannot change schools.");
  const school = await pool.query<{ status: string }>(`select status from schools where id = $1`, [schoolId]);
  const current = school.rows[0]?.status;
  if (status === "paused" && current !== "active") refuse("Only an active school can be paused.");
  if (status === "active" && current !== "paused") refuse("Only a paused school can be reopened.");
  await pool.query(`update schools set status = $1 where id = $2`, [status, schoolId]);
}

export async function setPasswordWithInvite(token: string, password: string) {
  if (password.length < 8) refuse("Please use at least 8 characters.");
  const tokenHash = hashToken(token);
  const invite = await pool.query<{ id: string; school_id: string; user_id: string }>(
    `select id, school_id, user_id from find_open_invite($1)`,
    [tokenHash],
  );
  const row = invite.rows[0];
  if (!row) refuse("This link is no longer valid.");

  const passwordHash = await hashPassword(password);
  const existing = await pool.query(`select id from accounts where user_id = $1 and provider_id = 'credential'`, [
    row.user_id,
  ]);
  if (existing.rows[0]) {
    await pool.query(`update accounts set password = $1, updated_at = now() where id = $2`, [
      passwordHash,
      existing.rows[0].id,
    ]);
  } else {
    await pool.query(
      `insert into accounts (id, user_id, account_id, provider_id, password)
       values ($1, $2, $3, 'credential', $4)`,
      [randomUUID(), row.user_id, row.user_id, passwordHash],
    );
  }
  await pool.query(`select mark_invite_used($1)`, [tokenHash]);
}

export async function chooseSchool(actor: Actor, schoolId: string) {
  const membership = actor.memberships.find((item) => item.schoolId === schoolId);
  if (!membership) refuse("You cannot open that school.");
  await pool.query(`update auth_sessions set current_school_id = $1, updated_at = now() where id = $2`, [
    schoolId,
    actor.sessionId,
  ]);
}

export async function loadActorForTest(userId: string, schoolId: string | null): Promise<Actor> {
  const user = await pool.query<{ name: string; email: string; is_platform_owner: boolean }>(
    `select name, email, is_platform_owner from users where id = $1`,
    [userId],
  );
  const memberships = await withUser(pool, userId, async (client) => {
    const result = await client.query<{
      schoolId: string;
      schoolName: string;
      status: "waiting" | "active" | "paused";
      role: Role;
    }>(
      `select m.school_id as "schoolId", s.name as "schoolName", s.status, m.role
       from memberships m join schools s on s.id = m.school_id
       where m.user_id = $1 and m.active = true`,
      [userId],
    );
    return result.rows.filter((item) => item.status === "active" || item.status === "paused");
  });
  const current = memberships.find((item) => item.schoolId === schoolId) ?? null;
  return {
    userId,
    name: user.rows[0].name,
    email: user.rows[0].email,
    isPlatformOwner: user.rows[0].is_platform_owner,
    sessionId: "test",
    schoolId: current?.schoolId ?? null,
    schoolName: current?.schoolName ?? null,
    schoolStatus: current?.status ?? null,
    role: current?.role ?? null,
    memberships,
  };
}
