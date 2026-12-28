import { BackLink } from "@/components/BackLink";
import { BatchForm } from "@/components/BatchForm";
import { InactiveButton } from "@/components/InactiveButton";
import { PageTitle } from "@/components/PageTitle";
import { canWrite, requireAdmin } from "@/lib/access";
import { batchHasEnded } from "@/lib/batch-code";
import { todayInZone } from "@/lib/holiday-dates";
import { SetupPage, setupMetadata } from "@/lib/setup-page";
import { listBatches, listCourses, readSchoolIdentity } from "@/lib/setup-read";

export const instant = false;
export const metadata = setupMetadata;

export default async function EditBatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor, allowed } = await requireAdmin();
  const { id } = await params;
  const batch = allowed ? (await listBatches(actor)).find((item) => item.id === id) : undefined;
  const courses = allowed ? await listCourses(actor) : [];
  const identity = allowed ? await readSchoolIdentity(actor) : null;
  const today = todayInZone(identity?.time_zone ?? "Asia/Yangon");
  const ended = Boolean(batch && batchHasEnded(batch.end_date, today));

  return (
    <SetupPage>
      {batch ? (
        <>
          <PageTitle title={batch.code} />
          <BackLink href="/setup/batches">Back</BackLink>
          <BatchForm batch={batch} courses={courses} ended={ended} disabled={!canWrite(actor) || !batch.active} />
          {batch.active ? (
            <InactiveButton kind="batch" id={batch.id} disabled={!canWrite(actor)} label="Delete" />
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
