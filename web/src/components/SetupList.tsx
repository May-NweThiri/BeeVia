"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { InactiveButton } from "@/components/InactiveButton";
import { PauseTeacherButton } from "@/components/PauseTeacherButton";
import { SearchBox } from "@/components/SearchBox";

export function SetupList({
  items,
  canDelete = false,
}: {
  items: {
    id: string;
    href: string;
    title: string;
    detail: string;
    search: string;
    kind?: string;
    active?: boolean;
    paused?: boolean;
    deletable?: boolean;
  }[];
  canDelete?: boolean;
}) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) => item.search.toLowerCase().includes(needle));
  }, [items, query]);

  return (
    <div className="style-stack">
      <SearchBox value={query} onChange={setQuery} />
      <ul className="setup-list">
        {shown.map((item) => (
          <li key={item.id} className="setup-list-row">
            {item.kind === "account" ? (
              <div>
                <strong>{item.title}</strong>
                <span className="quiet">{item.detail}</span>
              </div>
            ) : (
              <Link href={item.href}>
                <strong>{item.title}</strong>
                <span className="quiet">{item.detail}</span>
              </Link>
            )}
            {item.kind ? (
              <div className="choice-row">
                {item.kind !== "account" ? (
                  <Link className="choice-button" href={item.href}>
                    Edit
                  </Link>
                ) : null}
                {item.kind === "teacher" && item.active !== false && canDelete ? (
                  <PauseTeacherButton id={item.id} paused={Boolean(item.paused)} disabled={!canDelete} />
                ) : null}
                {item.active !== false && item.deletable !== false && canDelete ? (
                  <InactiveButton kind={item.kind} id={item.id} disabled={!canDelete} label="Delete" />
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
