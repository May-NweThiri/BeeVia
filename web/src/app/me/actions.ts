"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireTeacher } from "@/lib/access";
import { AvailabilityError, saveAvailability } from "@/lib/availability-save";

export async function saveAvailabilityAction(formData: FormData) {
  const { actor, allowed } = await requireTeacher();
  if (!allowed) redirect("/me");
  const days = formData
    .getAll("day")
    .map((value) => Number(value))
    .filter((value) => value >= 1 && value <= 7);
  try {
    const result = await saveAvailability(actor, days);
    revalidatePath("/me");
    revalidatePath("/today");
    redirect(result.request ? "/me?saved=request" : "/me?saved=1");
  } catch (error) {
    if (error instanceof AvailabilityError) {
      redirect(`/me?message=${encodeURIComponent(error.message)}`);
    }
    throw error;
  }
}
