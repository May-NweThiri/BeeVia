"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { APP_NAME, AREA_LEARN, AREA_MANAGE, AREA_TEACH } from "@/lib/brand";
import { MANAGE_LINKS } from "@/lib/nav";
import { PersonMenu } from "@/components/PersonMenu";
import { Wordmark } from "@/components/Wordmark";

type AppHeaderProps = {
  area: "manage" | "teach" | "learn" | "platform";
  schoolName: string | null;
  personName: string;
  schools: { schoolId: string; schoolName: string }[];
  currentSchoolId: string | null;
  showSetup?: boolean;
};

export function AppHeader({ area, schoolName, personName, schools, currentSchoolId, showSetup = false }: AppHeaderProps) {
  const pathname = usePathname();
  const areaName =
    area === "teach" ? AREA_TEACH : area === "learn" ? AREA_LEARN : area === "platform" ? APP_NAME : AREA_MANAGE;
  const links =
    area === "manage"
      ? [...MANAGE_LINKS]
      : area === "teach"
        ? [
            { href: "/me", label: "My page" },
            { href: "/holidays", label: "Holidays" },
          ]
        : area === "learn"
          ? [
              { href: "/my-class", label: "My class" },
              { href: "/holidays", label: "Holidays" },
            ]
          : [{ href: "/platform", label: "Schools" }];

  return (
    <header className="page-header">
      <div className="page-header-inner">
        <Link href={links[0].href} className="brand-lockup">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" width={44} height={36} />
          <span>
            <Wordmark area={area === "platform" ? undefined : areaName} />
            {schoolName ? <span className="school-name">{schoolName}</span> : null}
          </span>
        </Link>
        <nav className="page-nav" aria-label={areaName}>
          {links.map((link) => {
            const current = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={current ? `nav-link nav-link-current nav-${area}` : "nav-link"}
                aria-current={current ? "page" : undefined}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <PersonMenu name={personName} schools={schools} currentSchoolId={currentSchoolId} showSetup={showSetup} />
      </div>
    </header>
  );
}
