import { BackLink } from "@/components/BackLink";
import { InactiveButton } from "@/components/InactiveButton";
import { PageTitle } from "@/components/PageTitle";
import { PauseTeacherButton } from "@/components/PauseTeacherButton";
import { TeacherForm } from "@/components/TeacherForm";
import { canWrite, requireAdmin } from "@/lib/access";
import { SetupPage, setupMetadata } from "@/lib/setup-page";
import { listCourses, listTeachers, readClosedWeekdays } from "@/lib/setup-read";

export const instant = false;
export const metadata = setupMetadata;

export default async function EditTeacherPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor, allowed } = await requireAdmin();
  const { id } = await params;
  const teacher = allowed ? (await listTeachers(actor)).find((item) => item.id === id && item.active) : undefined;
  const courses = allowed ? (await listCourses(actor)).filter((course) => course.active) : [];
  const closed = allowed ? await readClosedWeekdays(actor) : [];

  return (
    <SetupPage>
      {teacher ? (
        <>
          <PageTitle title={teacher.name} />
          <BackLink href="/setup/teachers">Back</BackLink>
          {teacher.paused ? <p>Paused</p> : null}
          <TeacherForm teacher={teacher} courses={courses} closed={closed} disabled={!canWrite(actor)} />
          <div className="choice-row">
            <PauseTeacherButton id={teacher.id} paused={teacher.paused} disabled={!canWrite(actor)} />
            <InactiveButton kind="teacher" id={teacher.id} disabled={!canWrite(actor)} label="Delete" />
          </div>
        </>
      ) : (
        <PageTitle title="You cannot open this page." />
      )}
    </SetupPage>
  );
}
