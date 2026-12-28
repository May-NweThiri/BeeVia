import { pauseSchoolAction, reopenSchoolAction } from "@/app/actions";
import { ApproveForm } from "@/components/ApproveForm";
import { PageTitle } from "@/components/PageTitle";
import { Refused } from "@/components/Refused";
import { requirePlatformOwner } from "@/lib/access";
import { AppShell } from "@/lib/shell";
import { listSchools } from "@/lib/saves";
import { MainButton } from "@/components/MainButton";

export const instant = false;

export default async function PlatformPage() {
  const { actor, allowed } = await requirePlatformOwner();
  if (!allowed) {
    return (
      <AppShell actor={actor} area={actor.role === "teacher" ? "teach" : actor.role === "student" ? "learn" : "manage"}>
        <Refused />
      </AppShell>
    );
  }

  const schools = await listSchools(actor);
  return (
    <AppShell actor={actor} area="platform">
      <PageTitle title="Schools" />
      <div className="style-stack">
        {schools.map((school) => (
          <section key={school.id} className="card">
            <h2 className="section-title">{school.name}</h2>
            <p>
              {school.region}, {school.time_zone}. Status: {school.status}.
            </p>
            {school.status === "waiting" ? <ApproveForm schoolId={school.id} /> : null}
            {school.status === "active" ? (
              <form action={pauseSchoolAction}>
                <input type="hidden" name="schoolId" value={school.id} />
                <MainButton type="submit">Pause</MainButton>
              </form>
            ) : null}
            {school.status === "paused" ? (
              <form action={reopenSchoolAction}>
                <input type="hidden" name="schoolId" value={school.id} />
                <MainButton type="submit">Reopen</MainButton>
              </form>
            ) : null}
          </section>
        ))}
      </div>
    </AppShell>
  );
}
