import { BackLink } from "@/components/BackLink";
import { ImportForm } from "@/components/ImportForm";
import { PageTitle } from "@/components/PageTitle";
import { canWrite, requireAdmin } from "@/lib/access";
import { SetupPage, setupMetadata } from "@/lib/setup-page";

export const instant = false;
export const metadata = setupMetadata;

export default async function ImportCoursesPage() {
  const { actor } = await requireAdmin();
  return (
    <SetupPage>
      <PageTitle title="Import courses" />
      <BackLink href="/setup/courses">Back</BackLink>
      <p>Match the columns, check the preview, then press Import. Nothing is saved before that.</p>
      <ImportForm kind="courses" disabled={!canWrite(actor)} />
    </SetupPage>
  );
}
