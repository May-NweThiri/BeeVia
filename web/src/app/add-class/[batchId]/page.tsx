import type { Metadata } from "next";
import { AddClassForm } from "@/components/AddClassForm";
import { BackLink } from "@/components/BackLink";
import { DeleteClassButton } from "@/components/DeleteClassButton";
import { PageTitle } from "@/components/PageTitle";
import { Refused } from "@/components/Refused";
import { canWrite, firstPage, requireAdmin } from "@/lib/access";
import { readDraftClass } from "@/lib/add-class";
import { AREA_MANAGE } from "@/lib/brand";
import { listBatches, listCourses, listRooms, listTeachers, readClosedWeekdays, readSchoolSetup, teacherCanBeAssigned } from "@/lib/setup-read";
import { AppShell } from "@/lib/shell";

export const instant = false;
export const metadata: Metadata = { title: AREA_MANAGE };

export default async function EditClassPage({ params }: { params: Promise<{ batchId: string }> }) {
  const { actor, allowed } = await requireAdmin();
  if (!allowed) {
    return (
      <AppShell actor={actor} area={actor.role === "teacher" ? "teach" : "learn"}>
        <Refused href={firstPage(actor)} />
      </AppShell>
    );
  }

  const { batchId } = await params;
  const current = await readDraftClass(actor, batchId);
  const courses = (await listCourses(actor)).filter((course) => course.active);
  const batches = (await listBatches(actor)).filter((batch) => batch.active);
  const teachers = (await listTeachers(actor)).filter(
    (teacher) => teacherCanBeAssigned(teacher) || teacher.id === current?.teacherId,
  );
  const rooms = (await listRooms(actor)).filter((room) => room.active);
  const setup = await readSchoolSetup(actor);
  const closed = await readClosedWeekdays(actor);

  return (
    <AppShell actor={actor} area="manage">
      <PageTitle title={current ? `Edit ${current.course} ${current.batchCode}` : "You cannot open this page."} />
      <BackLink href="/add-class">Back</BackLink>
      {current ? (
        <>
          <AddClassForm
            courses={courses}
            batches={batches}
            teachers={teachers}
            rooms={rooms}
            slots={setup.slots}
            closed={closed}
            disabled={!canWrite(actor)}
            existing={{
              courseId: current.courseId,
              batchId: current.batchId,
              teacherId: current.teacherId,
              roomId: current.roomId,
              slotId: current.slotId,
              weekdays: current.weekdays,
            }}
          />
          <DeleteClassButton
            batchId={current.batchId}
            label={`${current.course} ${current.batchCode}`}
            disabled={!canWrite(actor)}
          />
        </>
      ) : null}
    </AppShell>
  );
}
