import { PersonMenu } from "@/components/PersonMenu";
import { Wordmark } from "@/components/Wordmark";
import { MessageBar } from "@/components/MessageBar";
import type { Actor } from "@/lib/access";
import { AREA_LEARN, AREA_TEACH } from "@/lib/brand";

export function PhoneShell({
  actor,
  area,
  children,
}: {
  actor: Actor;
  area: "teach" | "learn";
  children: React.ReactNode;
}) {
  const areaName = area === "teach" ? AREA_TEACH : AREA_LEARN;
  return (
    <>
      <header className="phone-header">
        <div className="phone-header-inner">
          <span className="brand-lockup">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="" width={44} height={36} />
            <Wordmark area={areaName} />
          </span>
          <PersonMenu
            name={actor.name}
            schools={actor.memberships.map((item) => ({ schoolId: item.schoolId, schoolName: item.schoolName }))}
            currentSchoolId={actor.schoolId}
          />
        </div>
      </header>
      <main className="phone-main">
        {actor.schoolStatus === "paused" ? (
          <MessageBar>This school is paused. You can read, but you cannot make changes.</MessageBar>
        ) : null}
        {children}
      </main>
    </>
  );
}
