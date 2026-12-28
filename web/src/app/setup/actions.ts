"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/access";
import { guessColumn } from "@/lib/csv";
import {
  existingImportKeys,
  previewImport,
  runImport,
} from "@/lib/setup-import";
import { IMPORT_FIELDS, type ImportKind } from "@/lib/import-fields";
import { readCourse } from "@/lib/setup-read";
import {
  createAccount,
  makeInactive,
  markHolidaysChecked,
  saveBatch,
  saveCourse,
  saveRoom,
  saveSchool,
  saveTeacher,
  setTeacherPaused,
  SetupError,
  type SlotInput,
} from "@/lib/setup-save";

export type FormState = {
  message?: string;
  errors?: Record<string, string>;
  values?: Record<string, string>;
  link?: string;
  sessions?: string[];
  needsConfirm?: boolean;
};

function fail(error: unknown, values?: Record<string, string>): FormState {
  if (error instanceof SetupError) {
    return {
      message: error.field ? undefined : error.message,
      errors: error.field ? { [error.field]: error.message } : undefined,
      values,
    };
  }
  if (typeof error === "object" && error && "code" in error && error.code === "23505") {
    return { message: "That name or code is already used in this school.", values };
  }
  return { message: "Something went wrong. Please try again.", values };
}

async function admin() {
  const { actor, allowed } = await requireAdmin();
  if (!allowed) throw new SetupError("You cannot change this school.");
  return actor;
}

function refresh() {
  revalidatePath("/setup", "layout");
  revalidatePath("/today");
  revalidatePath("/holidays");
}

export async function saveSchoolAction(_prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const values = Object.fromEntries([...formData.entries()].map(([key, value]) => [key, String(value)]));
  try {
    const actor = await admin();
    const slotCount = Number(formData.get("slotCount") ?? 0);
    const slots: SlotInput[] = [];
    for (let i = 0; i < slotCount; i += 1) {
      slots.push({
        id: String(formData.get(`slotId${i}`) ?? "") || undefined,
        start: String(formData.get(`slotStart${i}`) ?? ""),
        end: String(formData.get(`slotEnd${i}`) ?? ""),
        evening: formData.get(`slotEvening${i}`) === "yes",
      });
    }
    const closedWeekdays = formData.getAll("closed").map((value) => Number(value));
    const result = await saveSchool(actor, {
      name: String(formData.get("name") ?? ""),
      timeZone: String(formData.get("timeZone") ?? ""),
      region: String(formData.get("region") ?? ""),
      closedWeekdays,
      maxDays: String(formData.get("maxDays") ?? ""),
      slots,
      confirm: formData.get("confirm") === "yes",
    });
    if (result.needsConfirm) {
      return { needsConfirm: true, sessions: result.sessions, values };
    }
    refresh();
    return { message: "Saved." };
  } catch (error) {
    return fail(error, values);
  }
}

export async function saveTeacherAction(_prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const values = Object.fromEntries([...formData.entries()].map(([key, value]) => [key, String(value)]));
  try {
    const actor = await admin();
    await saveTeacher(actor, {
      id: String(formData.get("id") ?? "") || undefined,
      name: String(formData.get("name") ?? ""),
      courseIds: formData.getAll("courseId").map(String),
      weeklyHourLimit: String(formData.get("weeklyHourLimit") ?? ""),
      evenings: formData.get("evenings") === "yes",
      days: formData.getAll("day").map((value) => Number(value)),
    });
  } catch (error) {
    return fail(error, values);
  }
  refresh();
  redirect("/setup/teachers");
}

export async function saveRoomAction(_prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const values = Object.fromEntries([...formData.entries()].map(([key, value]) => [key, String(value)]));
  try {
    await saveRoom(await admin(), {
      id: String(formData.get("id") ?? "") || undefined,
      number: String(formData.get("number") ?? ""),
      name: String(formData.get("name") ?? ""),
      seats: String(formData.get("seats") ?? ""),
    });
  } catch (error) {
    return fail(error, values);
  }
  refresh();
  redirect("/setup/rooms");
}

export async function saveCourseAction(_prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const values = Object.fromEntries([...formData.entries()].map(([key, value]) => [key, String(value)]));
  try {
    const actor = await admin();
    const id = String(formData.get("id") ?? "") || undefined;
    const existing = id ? await readCourse(actor, id) : null;
    if (id && !existing) throw new SetupError("You cannot change this school.");
    await saveCourse(actor, {
      id,
      name: String(formData.get("name") ?? ""),
      weeks: existing ? String(existing.weeks) : "4",
      sessionsPerWeek: String(formData.get("sessionsPerWeek") ?? ""),
      colour: String(formData.get("colour") ?? ""),
      allowedWeekdays: formData.getAll("allowedWeekdays").map(Number),
      allowedSlotIds: existing?.allowedSlotIds ?? [],
      timeOptionsPerMonth: existing ? String(existing.time_options_per_month) : "2",
      preferredTeacherIds: formData.getAll("preferredTeacherIds").map(String),
      exceptionEndDate: existing?.exception?.end_date,
      exceptionWeekdays: existing?.exception?.weekdays,
      exceptionSlotIds: existing?.exception?.slot_ids,
    });
  } catch (error) {
    return fail(error, values);
  }
  refresh();
  redirect("/setup/courses");
}

export async function saveBatchAction(_prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const values = Object.fromEntries([...formData.entries()].map(([key, value]) => [key, String(value)]));
  try {
    await saveBatch(await admin(), {
      id: String(formData.get("id") ?? "") || undefined,
      code: String(formData.get("code") ?? ""),
      courseId: String(formData.get("courseId") ?? ""),
      startDate: String(formData.get("startDate") ?? ""),
      endDate: String(formData.get("endDate") ?? ""),
      expectedStudents: String(formData.get("expectedStudents") ?? ""),
      minimumStudents: String(formData.get("minimumStudents") ?? ""),
      totalSessions: String(formData.get("totalSessions") ?? ""),
    });
  } catch (error) {
    return fail(error, values);
  }
  refresh();
  redirect("/setup/batches");
}

export async function makeInactiveAction(_prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const kind = String(formData.get("kind") ?? "");
  try {
    const result = await makeInactive(
      await admin(),
      kind,
      String(formData.get("id") ?? ""),
      formData.get("confirm") === "yes",
    );
    if (result.needsConfirm) {
      return {
        needsConfirm: true,
        message: result.used ? "This is in use. Make it inactive?" : "Make this inactive?",
      };
    }
    refresh();
  } catch (error) {
    return fail(error);
  }
  if (kind === "teacher") redirect("/setup/teachers");
  return { message: "Made inactive." };
}

export async function setTeacherPausedAction(_prev: FormState | undefined, formData: FormData): Promise<FormState> {
  try {
    await setTeacherPaused(await admin(), String(formData.get("id") ?? ""), formData.get("paused") === "yes");
    refresh();
    return { message: formData.get("paused") === "yes" ? "Paused." : "Resumed." };
  } catch (error) {
    return fail(error);
  }
}

export async function createAccountAction(_prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const values = Object.fromEntries([...formData.entries()].map(([key, value]) => [key, String(value)]));
  try {
    const link = await createAccount(await admin(), {
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      role: String(formData.get("role") ?? ""),
      teacherId: String(formData.get("teacherId") ?? ""),
      batchId: String(formData.get("batchId") ?? ""),
    });
    refresh();
    return { message: "Copy this link and give it to the person.", link };
  } catch (error) {
    return fail(error, values);
  }
}

export async function markHolidaysAction() {
  await markHolidaysChecked(await admin());
  refresh();
}

export async function previewImportAction(_prev: FormState | undefined, formData: FormData) {
  try {
    const actor = await admin();
    const kind = String(formData.get("kind") ?? "") as ImportKind;
    const text = String(formData.get("csv") ?? "");
    const mapping: Record<string, number> = {};
    for (const field of IMPORT_FIELDS[kind]) {
      mapping[field.key] = Number(formData.get(`map_${field.key}`) ?? -1);
    }
    const existing = await existingImportKeys(actor, kind);
    return { preview: previewImport(kind, text, mapping, existing), csv: text, mapping, kind };
  } catch (error) {
    return fail(error);
  }
}

export async function runImportAction(_prev: FormState | undefined, formData: FormData): Promise<FormState> {
  try {
    const actor = await admin();
    const kind = String(formData.get("kind") ?? "") as ImportKind;
    const mapping: Record<string, number> = {};
    for (const field of IMPORT_FIELDS[kind]) {
      mapping[field.key] = Number(formData.get(`map_${field.key}`) ?? -1);
    }
    const result = await runImport(actor, kind, String(formData.get("csv") ?? ""), mapping);
    refresh();
    return {
      message:
        result.problems.length === 0
          ? `Imported ${result.saved} rows.`
          : `Imported ${result.saved} rows. ${result.problems.length} rows were not saved.`,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function readCsvHeaders(text: string, kind: ImportKind) {
  const { parseCsv } = await import("@/lib/csv");
  const table = parseCsv(text);
  const mapping: Record<string, number> = {};
  for (const field of IMPORT_FIELDS[kind]) {
    mapping[field.key] = guessColumn(table.headers, field.names);
  }
  return { headers: table.headers, mapping };
}
