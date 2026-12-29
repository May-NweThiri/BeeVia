"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSchool } from "@/lib/access";
import {
  approveHolidayMoves,
  confirmHolidayYear,
  confirmOfficialHoliday,
  HolidayError,
  loadHolidayDraft,
  removeHoliday,
  saveHoliday,
  saveMyCalendar,
} from "@/lib/holiday-save";

export type HolidayFormState = {
  message?: string;
  ok?: boolean;
  errors?: Record<string, string>;
  values?: Record<string, string>;
};

function fail(error: unknown, values?: Record<string, string>): HolidayFormState {
  if (error instanceof HolidayError) {
    return {
      message: error.field ? undefined : error.message,
      errors: error.field ? { [error.field]: error.message } : undefined,
      values,
    };
  }
  if (typeof error === "object" && error && "code" in error && error.code === "23505") {
    return { message: "That holiday is already on the list.", values };
  }
  return { message: "Something went wrong. Please try again.", values };
}

function refresh() {
  revalidatePath("/holidays");
  revalidatePath("/setup");
  revalidatePath("/today");
  revalidatePath("/timetable");
  revalidatePath("/find-free");
  revalidatePath("/my-class");
  revalidatePath("/me");
}

export async function saveMyCalendarAction(formData: FormData) {
  const actor = await requireSchool();
  await saveMyCalendar(actor, String(formData.get("region") ?? ""));
  refresh();
}

export async function loadDraftAction(_prev: HolidayFormState | undefined, formData: FormData) {
  const values = Object.fromEntries([...formData.entries()].map(([key, value]) => [key, String(value)]));
  try {
    const loaded = await loadHolidayDraft(
      await requireSchool(),
      String(formData.get("region") ?? ""),
      String(formData.get("year") ?? ""),
    );
    refresh();
    if (loaded.year === Number(formData.get("currentYear"))) {
      return { message: loaded.confirmed
        ? `The ${loaded.year} school holidays are already confirmed. The draft did not replace them.`
        : "Draft list loaded. Check each day, then confirm the days that are right." };
    }
  } catch (error) {
    return fail(error, values);
  }
  redirect(`/holidays?year=${Number(formData.get("year"))}&month=1`);
}

export async function saveHolidayAction(_prev: HolidayFormState | undefined, formData: FormData) {
  const values = Object.fromEntries([...formData.entries()].map(([key, value]) => [key, String(value)]));
  try {
    const saved = await saveHoliday(await requireSchool(), {
      id: String(formData.get("id") ?? "") || undefined,
      date: String(formData.get("date") ?? ""),
      name: String(formData.get("name") ?? ""),
      status: String(formData.get("status") ?? "confirmed"),
    });
    refresh();
    return { message: saved.confirmedNow ? "This day is confirmed." : "Saved.", ok: true };
  } catch (error) {
    return fail(error, values);
  }
}

export async function removeHolidayAction(formData: FormData) {
  await removeHoliday(await requireSchool(), String(formData.get("id") ?? ""));
  refresh();
}

export async function confirmYearAction(_prev: HolidayFormState | undefined, formData: FormData) {
  try {
    await confirmHolidayYear(await requireSchool(), String(formData.get("year") ?? ""), formData.get("addOfficial") === "yes");
    refresh();
    return { message: "This year is confirmed." };
  } catch (error) {
    return fail(error);
  }
}

export async function confirmOfficialDayAction(_prev: HolidayFormState | undefined, formData: FormData) {
  try {
    await confirmOfficialHoliday(
      await requireSchool(),
      String(formData.get("year") ?? ""),
      String(formData.get("date") ?? ""),
      String(formData.get("name") ?? ""),
    );
    refresh();
    return { message: "This day is confirmed.", ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function approveMovesAction() {
  await approveHolidayMoves(await requireSchool());
  refresh();
}
