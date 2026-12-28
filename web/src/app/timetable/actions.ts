"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSchool } from "@/lib/access";
import { timetableHref, type TimetableVersionKind } from "@/lib/timetable";
import { cancelSession, copyPublishedToDraft, publishVersion, SchedulingError } from "@/scheduling/db";
import { cancelBuildJob, JobError, setPlacementLock, startBuildJob } from "@/lib/timetable-jobs";

function back(formData: FormData, extra: { version?: TimetableVersionKind; session?: string } = {}) {
  const week = String(formData.get("week") ?? "");
  const room = String(formData.get("room") ?? "");
  const version = extra.version ?? (String(formData.get("version") ?? "") === "draft" ? "draft" : "published");
  const day = String(formData.get("day") ?? "") || undefined;
  return timetableHref({ week, room, version, day, session: extra.session });
}

export async function startDraftAction(formData: FormData) {
  const actor = await requireSchool();
  try {
    await copyPublishedToDraft(actor);
  } catch (error) {
    if (!(error instanceof SchedulingError) || error.message !== "A draft timetable already exists.") {
      throw error;
    }
  }
  revalidatePath("/timetable");
  redirect(back(formData, { version: "draft" }));
}

export async function cancelClassAction(formData: FormData) {
  const actor = await requireSchool();
  await cancelSession(actor, String(formData.get("session") ?? ""));
  revalidatePath("/timetable");
  redirect(back(formData));
}

export async function buildTimetableAction(formData: FormData) {
  const actor = await requireSchool();
  try {
    await startBuildJob(actor);
  } catch (error) {
    if (!(error instanceof JobError)) throw error;
  }
  revalidatePath("/timetable");
  redirect(back(formData));
}

export async function cancelBuildAction(formData: FormData) {
  const actor = await requireSchool();
  try {
    await cancelBuildJob(actor);
  } catch (error) {
    if (!(error instanceof JobError)) throw error;
  }
  revalidatePath("/timetable");
  redirect(back(formData));
}

export async function lockClassAction(formData: FormData) {
  const actor = await requireSchool();
  const locked = String(formData.get("locked") ?? "") === "1";
  await setPlacementLock(actor, String(formData.get("batchId") ?? ""), locked);
  revalidatePath("/timetable");
  redirect(back(formData, { version: "draft", session: String(formData.get("session") ?? "") }));
}

export async function publishDraftAction(formData: FormData) {
  const actor = await requireSchool();
  await publishVersion(actor, String(formData.get("versionId") ?? ""));
  revalidatePath("/timetable");
  redirect(back(formData, { version: "published" }));
}
