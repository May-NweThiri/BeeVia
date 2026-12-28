import { BackLink } from "@/components/BackLink";
import { PageTitle } from "@/components/PageTitle";
import { TeacherForm } from "@/components/TeacherForm";
import { canWrite, requireAdmin } from "@/lib/access";
import { SetupPage, setupMetadata } from "@/lib/setup-page";
import { listCourses, readClosedWeekdays } from "@/lib/setup-read";

export const instant = false;
export const metadata = setupMetadata;

export default async function NewTeacherPage() {
  const { actor, allowed } = await requireAdmin();
  const courses = allowed ? (await listCourses(actor)).filter((course) => course.active) : [];
  const closed = allowed ? await readClosedWeekdays(actor) : [];

  return (
    <SetupPage>
      <PageTitle title="Add a teacher" />
      <BackLink href="/setup/teachers">Back</BackLink>
      <TeacherForm courses={courses} closed={closed} disabled={!canWrite(actor)} />
    </SetupPage>
  );
}
