import { AppHeader } from "@/components/AppHeader";
import { MessageBar } from "@/components/MessageBar";
import type { Actor } from "@/lib/access";

export function AppShell({
  actor,
  area,
  children,
}: {
  actor: Actor;
  area: "manage" | "teach" | "learn" | "platform";
  children: React.ReactNode;
}) {
  return (
    <>
      <AppHeader
        area={area}
        schoolName={actor.schoolName}
        personName={actor.name}
        schools={actor.memberships.map((item) => ({ schoolId: item.schoolId, schoolName: item.schoolName }))}
        currentSchoolId={actor.schoolId}
        showSetup={actor.role === "admin"}
      />
      <main className="page-main">
        {actor.schoolStatus === "paused" ? (
          <MessageBar>This school is paused. You can read, but you cannot make changes.</MessageBar>
        ) : null}
        {children}
      </main>
    </>
  );
}
