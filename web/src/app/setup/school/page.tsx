import { BackLink } from "@/components/BackLink";
import { PageTitle } from "@/components/PageTitle";
import { SchoolForm } from "@/components/SchoolForm";
import { canWrite, requireAdmin } from "@/lib/access";
import { SetupPage, setupMetadata } from "@/lib/setup-page";
import { listDraftRegions, regionName } from "@/lib/holiday-drafts";
import { clockTime, readSchoolSetup } from "@/lib/setup-read";

export const instant = false;
export const metadata = setupMetadata;

export default async function SchoolSetupPage() {
  const { actor, allowed } = await requireAdmin();
  const school = allowed ? await readSchoolSetup(actor) : null;
  const regions = listDraftRegions();
  if (school && !regions.some((item) => item.code === school.region)) {
    regions.unshift({ code: school.region, name: regionName(school.region) });
  }

  return (
    <SetupPage>
      <PageTitle title="School" />
      <BackLink href="/setup">Back</BackLink>
      {school ? (
        <SchoolForm
          name={school.name}
          timeZone={school.timeZone}
          region={school.region}
          regions={regions}
          closed={school.settings?.closed_weekdays ?? []}
          maxDays={school.settings?.max_teaching_days_per_week ?? 5}
          slots={school.slots.map((slot) => ({
            id: slot.id,
            start: clockTime(slot.start_time),
            end: clockTime(slot.end_time),
            evening: slot.is_evening,
          }))}
          disabled={!canWrite(actor)}
        />
      ) : null}
    </SetupPage>
  );
}
