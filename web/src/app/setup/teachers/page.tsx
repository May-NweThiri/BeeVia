import Link from "next/link";
import { BackLink } from "@/components/BackLink";
import { PageTitle } from "@/components/PageTitle";
import { SetupList } from "@/components/SetupList";
import { canWrite, requireAdmin } from "@/lib/access";
import { SetupPage, setupMetadata } from "@/lib/setup-page";
import { listTeachers } from "@/lib/setup-read";

export const instant = false;
export const metadata = setupMetadata;

export default async function TeachersSetupPage() {
  const { actor, allowed } = await requireAdmin();
  const teachers = allowed ? (await listTeachers(actor)).filter((teacher) => teacher.active) : [];

  return (
    <SetupPage>
      <PageTitle title="Teachers" />
      <BackLink href="/setup">Back</BackLink>
      <div className="setup-actions">
        <Link href="/setup/teachers/new" className="main-button">
          Add
        </Link>
        <Link href="/setup/teachers/import" className="text-button">
          Import from a file
        </Link>
      </div>
      <SetupList
        canDelete={canWrite(actor)}
        items={teachers.map((teacher) => ({
          id: teacher.id,
          href: `/setup/teachers/${teacher.id}`,
          title: teacher.name,
          detail: teacher.paused ? "Paused" : `${Number(teacher.weekly_hour_limit)} hours a week`,
          search: teacher.name,
          kind: "teacher",
          active: teacher.active,
          paused: teacher.paused,
        }))}
      />
      {canWrite(actor) ? null : <p className="quiet">This school is paused.</p>}
    </SetupPage>
  );
}
