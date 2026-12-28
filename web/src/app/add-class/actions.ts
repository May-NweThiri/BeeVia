"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/access";
import { addClass, AddClassError, deleteClass } from "@/lib/add-class";

export type AddClassState = {
  message?: string;
  errors?: Record<string, string>;
  saved?: boolean;
  sentence?: string;
};

export async function addClassAction(
  _prev: AddClassState | undefined,
  formData: FormData,
): Promise<AddClassState> {
  const { actor, allowed } = await requireAdmin();
  if (!allowed) return { message: "You cannot change this school." };
  try {
    const saved = await addClass(actor, {
      courseId: String(formData.get("courseId") ?? ""),
      batchId: String(formData.get("batchId") ?? ""),
      newBatchCode: String(formData.get("newBatchCode") ?? ""),
      startDate: String(formData.get("startDate") ?? ""),
      endDate: String(formData.get("endDate") ?? ""),
      expectedStudents: String(formData.get("expectedStudents") ?? ""),
      teacherId: String(formData.get("teacherId") ?? ""),
      roomId: String(formData.get("roomId") ?? ""),
      slotId: String(formData.get("slotId") ?? ""),
      weekdays: formData.getAll("day").map(Number),
    });
    revalidatePath("/timetable");
    revalidatePath("/add-class");
    revalidatePath("/today");
    return { saved: true, sentence: saved.sentence, message: "Saved to the draft." };
  } catch (error) {
    if (error instanceof AddClassError) {
      return {
        message: error.field ? undefined : error.message,
        errors: error.field ? { [error.field]: error.message } : undefined,
      };
    }
    if (typeof error === "object" && error && "code" in error && error.code === "23505") {
      return { errors: { batchId: "That batch code is already used." } };
    }
    return { message: "Something went wrong. Please try again." };
  }
}

export async function deleteClassAction(formData: FormData) {
  const { actor, allowed } = await requireAdmin();
  if (!allowed) return;
  try {
    await deleteClass(actor, String(formData.get("batchId") ?? ""));
  } catch (error) {
    if (!(error instanceof AddClassError)) throw error;
  }
  revalidatePath("/timetable");
  revalidatePath("/add-class");
  revalidatePath("/today");
}
