"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AREA_MANAGE, SAMPLE_SCHOOL_NAME } from "@/lib/brand";
import { MANAGE_LINKS } from "@/lib/nav";
import { Wordmark } from "@/components/Wordmark";

export function PageHeader() {
  const pathname = usePathname();

  return (
    <header className="page-header">
      <div className="page-header-inner">
        <Link href="/today" className="brand-lockup">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" width={44} height={36} />
          <span>
            <Wordmark area={AREA_MANAGE} />
            <span className="school-name">{SAMPLE_SCHOOL_NAME}</span>
          </span>
        </Link>
        <nav className="page-nav" aria-label="Manage">
          {MANAGE_LINKS.map((link) => {
            const current = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={current ? "nav-link nav-link-current" : "nav-link"}
                aria-current={current ? "page" : undefined}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
