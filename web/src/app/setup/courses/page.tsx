import Link from "next/link";
import { BackLink } from "@/components/BackLink";
import { PageTitle } from "@/components/PageTitle";
import { SetupList } from "@/components/SetupList";
import { canWrite, requireAdmin } from "@/lib/access";
import { SetupPage, setupMetadata } from "@/lib/setup-page";
import { listCourses } from "@/lib/setup-read";

export const instant = false;
export const metadata = setupMetadata;

export default async function CoursesSetupPage() {
  const { actor, allowed } = await requireAdmin();
  const courses = allowed ? (await listCourses(actor)).filter((course) => course.active) : [];

  return (
    <SetupPage>
      <PageTitle title="Courses" />
      <BackLink href="/setup">Back</BackLink>
      <div className="setup-actions">
        <Link href="/setup/courses/new" className="main-button">
          Add
        </Link>
        <Link href="/setup/courses/import" className="text-button">
          Import from a file
        </Link>
      </div>
      <SetupList
        canDelete={canWrite(actor)}
        items={courses.map((course) => ({
          id: course.id,
          href: `/setup/courses/${course.id}`,
          title: course.name,
          detail: course.active ? `${course.sessions_per_week} sessions a week` : "Inactive",
          search: course.name,
          kind: "course",
          active: course.active,
        }))}
      />
    </SetupPage>
  );
}
