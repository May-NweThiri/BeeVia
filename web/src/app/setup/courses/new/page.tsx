import { BackLink } from "@/components/BackLink";
import { CourseForm } from "@/components/CourseForm";
import { PageTitle } from "@/components/PageTitle";
import { canWrite, requireAdmin } from "@/lib/access";
import { SetupPage, setupMetadata } from "@/lib/setup-page";
import { listTeachers, teacherCanBeAssigned } from "@/lib/setup-read";

export const instant = false;
export const metadata = setupMetadata;

export default async function NewCoursePage() {
  const { actor } = await requireAdmin();
  const teachers = await listTeachers(actor);
  return (
    <SetupPage>
      <PageTitle title="Add a course" />
      <BackLink href="/setup/courses">Back</BackLink>
      <CourseForm
        teachers={teachers.filter(teacherCanBeAssigned).map((teacher) => ({ id: teacher.id, name: teacher.name }))}
        disabled={!canWrite(actor)}
      />
    </SetupPage>
  );
}
