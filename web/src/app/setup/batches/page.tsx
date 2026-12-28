import Link from "next/link";
import { BackLink } from "@/components/BackLink";
import { PageTitle } from "@/components/PageTitle";
import { SetupList } from "@/components/SetupList";
import { canWrite, requireAdmin } from "@/lib/access";
import { batchHasEnded } from "@/lib/batch-code";
import { todayInZone } from "@/lib/holiday-dates";
import { SetupPage, setupMetadata } from "@/lib/setup-page";
import { listBatches, readSchoolIdentity } from "@/lib/setup-read";

export const instant = false;
export const metadata = setupMetadata;

export default async function BatchesSetupPage() {
  const { actor, allowed } = await requireAdmin();
  const identity = allowed ? await readSchoolIdentity(actor) : null;
  const today = todayInZone(identity?.time_zone ?? "Asia/Yangon");
  const batches = allowed ? (await listBatches(actor)).filter((batch) => batch.active) : [];

  return (
    <SetupPage>
      <PageTitle title="Batches" />
      <BackLink href="/setup">Back</BackLink>
      <div className="setup-actions">
        <Link href="/setup/batches/new" className="main-button">
          Add
        </Link>
        <Link href="/setup/batches/import" className="text-button">
          Import from a file
        </Link>
      </div>
      <SetupList
        canDelete={canWrite(actor)}
        items={batches.map((batch) => ({
          id: batch.id,
          href: `/setup/batches/${batch.id}`,
          title: batch.code,
          detail: batchHasEnded(batch.end_date, today)
            ? `${batch.course}, ended ${batch.end_date}`
            : `${batch.course}, starts ${batch.start_date}, ends ${batch.end_date}`,
          search: `${batch.code} ${batch.course}`,
          kind: "batch",
          active: batch.active,
        }))}
      />
    </SetupPage>
  );
}
