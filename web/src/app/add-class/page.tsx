import type { Metadata } from "next";
import { AddClassForm } from "@/components/AddClassForm";
import { BackLink } from "@/components/BackLink";
import { PageTitle } from "@/components/PageTitle";
import { Refused } from "@/components/Refused";
import { canWrite, firstPage, requireAdmin } from "@/lib/access";
import { AREA_MANAGE } from "@/lib/brand";
import { todayInZone } from "@/lib/holiday-dates";
import { batchCanBeUsed, listBatches, listCourses, listRooms, listTeachers, readClosedWeekdays, readSchoolIdentity, readSchoolSetup, teacherCanBeAssigned } from "@/lib/setup-read";
import { AppShell } from "@/lib/shell";

export const instant = false;
export const metadata: Metadata = { title: AREA_MANAGE };

export default async function AddClassPage() {
  const { actor, allowed } = await requireAdmin();
  if (!allowed) {
    return (
      <AppShell actor={actor} area={actor.role === "teacher" ? "teach" : "learn"}>
        <Refused href={firstPage(actor)} />
      </AppShell>
    );
  }

  const courses = (await listCourses(actor)).filter((course) => course.active);
  const identity = await readSchoolIdentity(actor);
  const today = todayInZone(identity?.time_zone ?? "Asia/Yangon");
  const batches = (await listBatches(actor)).filter((batch) => batchCanBeUsed(batch, today));
  const teachers = (await listTeachers(actor)).filter(teacherCanBeAssigned);
  const rooms = (await listRooms(actor)).filter((room) => room.active);
  const setup = await readSchoolSetup(actor);
  const closed = await readClosedWeekdays(actor);
  const writable = canWrite(actor);

  return (
    <AppShell actor={actor} area="manage">
      <PageTitle title="Add a class" />
      <BackLink href="/timetable?version=draft">Back</BackLink>
      {courses.length === 0 || rooms.length === 0 || teachers.length === 0 ? (
        <p>Add a class name, a teacher and a room first.</p>
      ) : (
        <AddClassForm
          courses={courses}
          batches={batches}
          teachers={teachers}
          rooms={rooms}
          slots={setup.slots}
          closed={closed}
          disabled={!writable}
        />
      )}
    </AppShell>
  );
}
