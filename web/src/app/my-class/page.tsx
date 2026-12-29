import type { Metadata } from "next";
import { PhoneShell } from "@/components/PhoneShell";
import { Refused } from "@/components/Refused";
import { firstPage, requireStudent } from "@/lib/access";
import { AREA_LEARN } from "@/lib/brand";
import { readLearnPage } from "@/lib/learn-read";
import { phoneDate } from "@/lib/phone";
import { AppShell } from "@/lib/shell";

export const instant = false;
export const metadata: Metadata = { title: AREA_LEARN };

export default async function MyClassPage() {
  const { actor, allowed } = await requireStudent();
  if (!allowed) {
    return (
      <AppShell actor={actor} area={actor.role === "admin" ? "manage" : "teach"}>
        <Refused href={firstPage(actor)} />
      </AppShell>
    );
  }

  const page = await readLearnPage(actor);

  return (
    <PhoneShell actor={actor} area="learn">
      <section className="phone-band phone-band-learn">
        <span className="phone-icon" aria-hidden="true">
          <BooksIcon />
        </span>
        <div>
          <h1>{page.greeting}</h1>
          <p>{page.dateLine}</p>
        </div>
      </section>

      {page.nextClass ? (
        <section className="next-class-card">
          <p className="quiet-on-yellow">Next class</p>
          <h2>{page.nextClass.course}</h2>
          <p>{page.nextClass.when}</p>
          <p>
            {page.nextClass.room}, {page.nextClass.teacher}
          </p>
        </section>
      ) : (
        <section className="card">
          <p>{page.batchCode ? "You have no more classes on the published timetable." : "You are not in a batch yet."}</p>
        </section>
      )}

      <section>
        <h2 className="section-title">Later this week</h2>
        {page.laterThisWeek.length ? (
          <ul className="plain-list">
            {page.laterThisWeek.map((item) => (
              <li key={item.id}>
                {item.when}. {item.room}, {item.teacher}.
              </li>
            ))}
          </ul>
        ) : (
          <p>No more classes this week.</p>
        )}
      </section>

      {page.holiday ? (
        <section className="card">
          <p>{page.holiday}</p>
        </section>
      ) : null}

      <details className="phone-more">
        <summary className="choice-button">All coming sessions</summary>
        <ul className="plain-list">
          {page.coming.map((row) =>
            row.kind === "holiday" ? (
              <li key={`holiday-${row.date}-${row.name}`} className="holiday-line">
                {row.name}, {phoneDate(row.date)}. No class.
              </li>
            ) : (
              <li key={row.item.id}>
                {row.item.course}, {row.item.when}. {row.item.room}, {row.item.teacher}.
              </li>
            ),
          )}
        </ul>
      </details>
    </PhoneShell>
  );
}

function BooksIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28">
      <rect x="5" y="8" width="5" height="14" fill="currentColor" />
      <rect x="12" y="6" width="5" height="16" fill="currentColor" />
      <rect x="19" y="9" width="5" height="13" fill="currentColor" />
    </svg>
  );
}
