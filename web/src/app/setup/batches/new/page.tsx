import { BackLink } from "@/components/BackLink";
import { BatchForm } from "@/components/BatchForm";
import { PageTitle } from "@/components/PageTitle";
import { canWrite, requireAdmin } from "@/lib/access";
import { SetupPage, setupMetadata } from "@/lib/setup-page";
import { listCourses } from "@/lib/setup-read";

export const instant = false;
export const metadata = setupMetadata;

export default async function NewBatchPage() {
  const { actor, allowed } = await requireAdmin();
  const courses = allowed ? (await listCourses(actor)).filter((course) => course.active) : [];
  return (
    <SetupPage>
      <PageTitle title="Add a batch" />
      <BackLink href="/setup/batches">Back</BackLink>
      {courses.length === 0 ? (
        <p>Add a course first.</p>
      ) : (
        <BatchForm courses={courses} disabled={!canWrite(actor)} />
      )}
    </SetupPage>
  );
}
