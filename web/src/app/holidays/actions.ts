"use server";

import { revalidatePath } from "next/cache";
import { requireSchool } from "@/lib/access";
import {
  approveHolidayMoves,
  confirmHolidayYear,
  HolidayError,
  loadHolidayDraft,
  removeHoliday,
  saveHoliday,
  saveMyCalendar,
} from "@/lib/holiday-save";

export type HolidayFormState = {
  message?: string;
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
  return { message: "Something went wrong. Please try again.", values };
}

function refresh() {
  revalidatePath("/holidays");
  revalidatePath("/setup");
  revalidatePath("/today");
}

export async function saveMyCalendarAction(formData: FormData) {
  const actor = await requireSchool();
  await saveMyCalendar(actor, String(formData.get("region") ?? ""));
  refresh();
}

export async function loadDraftAction(_prev: HolidayFormState | undefined, formData: FormData) {
  const values = Object.fromEntries([...formData.entries()].map(([key, value]) => [key, String(value)]));
  try {
    await loadHolidayDraft(await requireSchool(), String(formData.get("region") ?? ""), String(formData.get("year") ?? ""));
    refresh();
    return { message: "Draft list loaded. Check the days, then confirm this year." };
  } catch (error) {
    return fail(error, values);
  }
}

export async function saveHolidayAction(_prev: HolidayFormState | undefined, formData: FormData) {
  const values = Object.fromEntries([...formData.entries()].map(([key, value]) => [key, String(value)]));
  try {
    await saveHoliday(await requireSchool(), {
      id: String(formData.get("id") ?? "") || undefined,
      date: String(formData.get("date") ?? ""),
      name: String(formData.get("name") ?? ""),
      status: String(formData.get("status") ?? "confirmed"),
    });
    refresh();
    return { message: "Saved." };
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
    await confirmHolidayYear(await requireSchool(), String(formData.get("year") ?? ""));
    refresh();
    return { message: "This year is confirmed." };
  } catch (error) {
    return fail(error);
  }
}

export async function approveMovesAction() {
  await approveHolidayMoves(await requireSchool());
  refresh();
}
