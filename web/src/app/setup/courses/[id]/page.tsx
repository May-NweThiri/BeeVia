import { BackLink } from "@/components/BackLink";
import { CourseForm } from "@/components/CourseForm";
import { InactiveButton } from "@/components/InactiveButton";
import { PageTitle } from "@/components/PageTitle";
import { canWrite, requireAdmin } from "@/lib/access";
import { SetupPage, setupMetadata } from "@/lib/setup-page";
import { listTeachers, readCourse, teacherCanBeAssigned } from "@/lib/setup-read";

export const instant = false;
export const metadata = setupMetadata;

export default async function EditCoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { actor, allowed } = await requireAdmin();
  const { id } = await params;
  const course = allowed ? await readCourse(actor, id) : null;
  const teachers = allowed ? await listTeachers(actor) : [];

  return (
    <SetupPage>
      {course ? (
        <>
          <PageTitle title={course.name} />
          <BackLink href="/setup/courses">Back</BackLink>
          <CourseForm
            course={course}
            teachers={teachers.filter(teacherCanBeAssigned).map((teacher) => ({ id: teacher.id, name: teacher.name }))}
            disabled={!canWrite(actor) || !course.active}
          />
          {course.active ? (
            <div className="choice-row setup-delete">
              <InactiveButton kind="course" id={course.id} disabled={!canWrite(actor)} label="Delete" />
            </div>
          ) : (
            <p>Inactive</p>
          )}
        </>
      ) : (
        <PageTitle title="You cannot open this page." />
      )}
    </SetupPage>
  );
}
