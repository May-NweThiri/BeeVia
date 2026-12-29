"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { actorFromUserId, getActor, homePage, requireAdmin, requireLogin, requirePlatformOwner } from "@/lib/access";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { WRONG_LOGIN } from "@/lib/password";
import {
  SaveError,
  approveSchool,
  chooseSchool,
  createPerson,
  requestSchool,
  saveMaxTeachingDays,
  newAdminInvite,
  setPasswordWithInvite,
  setSchoolStatus,
  updateTeacherName,
} from "@/lib/saves";

const failedLogins = new Map<string, { count: number; resetAt: number }>();

function loginKey(email: string) {
  return email.trim().toLowerCase();
}

function tooManyWrongPasswords(email: string) {
  const row = failedLogins.get(loginKey(email));
  return Boolean(row && row.resetAt > Date.now() && row.count >= 5);
}

function noteWrongPassword(email: string) {
  const key = loginKey(email);
  const now = Date.now();
  const row = failedLogins.get(key);
  if (!row || row.resetAt <= now) {
    failedLogins.set(key, { count: 1, resetAt: now + 60_000 });
    return;
  }
  row.count += 1;
}

function clearWrongPasswords(email: string) {
  failedLogins.delete(loginKey(email));
}

function messageOf(error: unknown) {
  if (error instanceof SaveError) return error.message;
  return "Something went wrong. Please try again.";
}

export async function signInAction(_prev: { message?: string } | undefined, formData: FormData) {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  if (tooManyWrongPasswords(email)) return { message: "Please wait before trying again." };

  let userId = "";
  try {
    const result = await auth.api.signInEmail({
      body: { email, password },
      headers: await headers(),
    });
    userId = result.user.id;
  } catch (error) {
    const status =
      typeof error === "object" && error
        ? Number("status" in error ? error.status : "statusCode" in error ? error.statusCode : 0)
        : 0;
    if (status === 429) return { message: "Please wait before trying again." };
    noteWrongPassword(email);
    return { message: WRONG_LOGIN };
  }

  clearWrongPasswords(email);
  const session = await pool.query<{ id: string; current_school_id: string | null }>(
    `select id, current_school_id from auth_sessions where user_id = $1 order by created_at desc limit 1`,
    [userId],
  );
  const sessionRow = session.rows[0];
  if (!sessionRow) return { message: WRONG_LOGIN };

  const actor = await actorFromUserId(userId, sessionRow.id, sessionRow.current_school_id);
  if (!actor) return { message: WRONG_LOGIN };
  if (actor.memberships.length === 1) {
    await chooseSchool(actor, actor.memberships[0].schoolId);
    redirect(await homePage({ ...actor, schoolId: actor.memberships[0].schoolId, role: actor.memberships[0].role }));
  }
  redirect(await homePage(actor));
}

export async function signOutAction() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/login");
}

export async function chooseSchoolAction(formData: FormData) {
  const actor = await requireLogin();
  await chooseSchool(actor, String(formData.get("schoolId") ?? ""));
  const next = await getActor();
  redirect(next ? await homePage(next) : "/login");
}

export async function requestSchoolAction(_prev: { message?: string } | undefined, formData: FormData) {
  try {
    await requestSchool({
      name: String(formData.get("name") ?? ""),
      region: String(formData.get("region") ?? ""),
      timeZone: String(formData.get("timeZone") ?? ""),
      contactName: String(formData.get("contactName") ?? ""),
      contactEmail: String(formData.get("contactEmail") ?? ""),
    });
  } catch (error) {
    return { message: messageOf(error) };
  }
  return { message: "Thank you. We will write when the school is ready." };
}

export async function setPasswordAction(_prev: { message?: string } | undefined, formData: FormData) {
  try {
    await setPasswordWithInvite(String(formData.get("token") ?? ""), String(formData.get("password") ?? ""));
  } catch (error) {
    return { message: messageOf(error) };
  }
  redirect("/login");
}

export async function saveDaysAction(_prev: { message?: string } | undefined, formData: FormData) {
  const { actor, allowed } = await requireAdmin();
  if (!allowed) return { message: "You cannot change this school." };
  try {
    await saveMaxTeachingDays(actor, Number(formData.get("days")));
  } catch (error) {
    return { message: messageOf(error) };
  }
  revalidatePath("/today");
  return { message: "Saved." };
}

export async function createPersonAction(_prev: { message?: string; link?: string } | undefined, formData: FormData) {
  const { actor, allowed } = await requireAdmin();
  if (!allowed) return { message: "You cannot change this school." };
  try {
    const link = await createPerson(actor, {
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      role: String(formData.get("role") ?? "") as "teacher" | "student",
    });
    return { message: "Copy this link and give it to the person.", link };
  } catch (error) {
    return { message: messageOf(error) };
  }
}

export async function updateTeacherAction(_prev: { message?: string } | undefined, formData: FormData) {
  const { actor, allowed } = await requireAdmin();
  if (!allowed) return { message: "You cannot change this school." };
  try {
    await updateTeacherName(actor, String(formData.get("teacherId") ?? ""), String(formData.get("name") ?? ""));
  } catch (error) {
    return { message: messageOf(error) };
  }
  revalidatePath("/people");
  return { message: "Saved." };
}

export async function approveSchoolAction(_prev: { message?: string; link?: string } | undefined, formData: FormData) {
  const { actor, allowed } = await requirePlatformOwner();
  if (!allowed) return { message: "You cannot change schools." };
  try {
    const link = await approveSchool(
      actor,
      String(formData.get("schoolId") ?? ""),
      String(formData.get("adminName") ?? ""),
      String(formData.get("adminEmail") ?? ""),
    );
    revalidatePath("/platform");
    return {
      message: "School approved. Copy this invite link.",
      link,
      email: String(formData.get("adminEmail") ?? ""),
    };
  } catch (error) {
    return { message: messageOf(error) };
  }
}

export async function newInviteAction(_prev: { message?: string; link?: string; email?: string } | undefined, formData: FormData) {
  const { actor, allowed } = await requirePlatformOwner();
  if (!allowed) return { message: "You cannot change schools." };
  try {
    const invite = await newAdminInvite(actor, String(formData.get("schoolId") ?? ""));
    return { message: `Invite link for ${invite.email}.`, link: invite.link, email: invite.email };
  } catch (error) {
    return { message: messageOf(error) };
  }
}

export async function pauseSchoolAction(formData: FormData) {
  const { actor, allowed } = await requirePlatformOwner();
  if (!allowed) redirect("/today");
  await setSchoolStatus(actor, String(formData.get("schoolId") ?? ""), "paused");
  revalidatePath("/platform");
}

export async function reopenSchoolAction(formData: FormData) {
  const { actor, allowed } = await requirePlatformOwner();
  if (!allowed) redirect("/today");
  await setSchoolStatus(actor, String(formData.get("schoolId") ?? ""), "active");
  revalidatePath("/platform");
}
