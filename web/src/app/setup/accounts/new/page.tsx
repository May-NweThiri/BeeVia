import { AccountForm } from "@/components/AccountForm";
import { BackLink } from "@/components/BackLink";
import { PageTitle } from "@/components/PageTitle";
import { canWrite, requireAdmin } from "@/lib/access";
import { SetupPage, setupMetadata } from "@/lib/setup-page";
import { listBatches, listTeachers, teacherCanBeAssigned } from "@/lib/setup-read";

export const instant = false;
export const metadata = setupMetadata;

export default async function NewAccountPage() {
  const { actor, allowed } = await requireAdmin();
  const teachers = allowed
    ? (await listTeachers(actor)).filter((teacher) => teacherCanBeAssigned(teacher) && !teacher.user_id)
    : [];
  const batches = allowed ? (await listBatches(actor)).filter((batch) => batch.active) : [];

  return (
    <SetupPage>
      <PageTitle title="Add a login" />
      <BackLink href="/setup/accounts">Back</BackLink>
      <AccountForm teachers={teachers} batches={batches} disabled={!canWrite(actor)} />
    </SetupPage>
  );
}
