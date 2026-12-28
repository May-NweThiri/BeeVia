"use client";

import Link from "next/link";
import { chooseSchoolAction, signOutAction } from "@/app/actions";

type PersonMenuProps = {
  name: string;
  schools: { schoolId: string; schoolName: string }[];
  currentSchoolId: string | null;
  showSetup?: boolean;
};

export function PersonMenu({ name, schools, currentSchoolId, showSetup = false }: PersonMenuProps) {
  return (
    <details className="person-menu">
      <summary>{name}</summary>
      <div className="person-menu-panel">
        {showSetup ? (
          <Link href="/setup" className="person-menu-item">
            Setup
          </Link>
        ) : null}
        {schools.length > 1
          ? schools.map((school) => (
              <form key={school.schoolId} action={chooseSchoolAction}>
                <input type="hidden" name="schoolId" value={school.schoolId} />
                <button type="submit" className="person-menu-item">
                  {school.schoolId === currentSchoolId ? `${school.schoolName} (current)` : school.schoolName}
                </button>
              </form>
            ))
          : null}
        <form action={signOutAction}>
          <button type="submit" className="person-menu-item">
            Log out
          </button>
        </form>
      </div>
    </details>
  );
}
