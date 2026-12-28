"use server";

import { revalidatePath } from "next/cache";
import { canWrite, requireAdmin, type Actor } from "@/lib/access";
import { classSentence } from "@/lib/find-free-page";
import { dayLabel } from "@/lib/timetable";
import { weekdayName, isoWeekday } from "@/lib/weekdays";
import { clockTime } from "@/lib/setup-read";
import { readSchedulingSnapshot, saveOneClass, savePlacement, SchedulingError } from "@/scheduling/db";

export type FindFreeSaveState = {
  saved?: boolean;
  taken?: boolean;
  message?: string;
  sentence?: string;
};

export async function saveFindFreeAction(
  _prev: FindFreeSaveState | undefined,
  formData: FormData,
): Promise<FindFreeSaveState> {
  const { actor, allowed } = await requireAdmin();
  if (!allowed) return { message: "You cannot change this school." };
  if (!canWrite(actor)) return { message: "This school is paused. You can read, but you cannot make changes." };
  const scope = String(formData.get("scope") ?? "once");
  const version = String(formData.get("version") ?? "published");
  const versionId = String(formData.get("versionId") ?? "");
  const batchId = String(formData.get("batchId") ?? "");
  const teacherId = String(formData.get("teacherId") ?? "");
  const roomId = String(formData.get("freeRoomId") ?? "");
  const slotId = String(formData.get("slotId") ?? "");
  const date = String(formData.get("date") ?? "");
  const sessionId = String(formData.get("sessionId") ?? "") || undefined;
  const weekdays = String(formData.get("weekdays") ?? "")
    .split(",")
    .map((item) => Number(item))
    .filter((item) => item >= 1 && item <= 7);

  try {
    if (scope === "every") {
      await savePlacement(actor, { versionId, batchId, teacherId, roomId, slotId, weekdays });
    } else {
      await saveOneClass(actor, {
        versionId,
        batchId,
        teacherId,
        roomId,
        slotId,
        date,
        sessionId,
      });
    }

    const snapshot = await readSchedulingSnapshot(actor, versionId);
    const teacher = snapshot.teachers.find((item) => item.id === teacherId);
    const room = snapshot.rooms.find((item) => item.id === roomId);
    const slot = snapshot.slots.find((item) => item.id === slotId);
    const batch = snapshot.batches.find((item) => item.id === batchId);
    const course = batch ? await courseName(actor, batch.courseId) : "";
    const sentence =
      teacher && room && slot && batch
        ? classSentence({
            course,
            teacher: teacher.name,
            room: room.name,
            date,
            start: clockTime(slot.startTime),
          })
        : `${weekdayName(isoWeekday(date))} ${dayLabel(date)}.`;
    revalidatePath("/find-free");
    revalidatePath("/timetable");
    return {
      saved: true,
      sentence,
      message: version === "published" ? "Saved." : "Saved to the draft.",
    };
  } catch (error) {
    if (error instanceof SchedulingError) {
      const taken = error.message.includes("Someone else saved a class");
      revalidatePath("/find-free");
      return { taken, message: error.message };
    }
    return { message: "Something went wrong. Please try again." };
  }
}

async function courseName(actor: Actor & { schoolId: string }, courseId: string) {
  const { withActorSchool } = await import("@/lib/access");
  return withActorSchool(actor, async (client) => {
    const result = await client.query<{ name: string }>(`select name from courses where id = $1`, [courseId]);
    return result.rows[0]?.name ?? "";
  });
}
