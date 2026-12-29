import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/Card";
import { ClassCard } from "@/components/ClassCard";
import { ExerciseBookRow } from "@/components/ExerciseBookRow";
import { Refused } from "@/components/Refused";
import { firstPage, requireAdmin } from "@/lib/access";
import { AREA_MANAGE } from "@/lib/brand";
import { AppShell } from "@/lib/shell";
import { classDetail } from "@/lib/today";
import { readTodayPage } from "@/lib/today-read";

export const instant = false;
export const metadata: Metadata = { title: AREA_MANAGE };

export default async function TodayPage() {
  const { actor, allowed } = await requireAdmin();
  if (!allowed) {
    return (
      <AppShell actor={actor} area={actor.role === "teacher" ? "teach" : "learn"}>
        <Refused href={firstPage(actor)} />
      </AppShell>
    );
  }

  const page = await readTodayPage(actor);

  return (
    <AppShell actor={actor} area="manage">
      <section className="welcome-band">
        <div className="welcome-copy">
          <h1>{page.greeting}</h1>
          <p>{page.dateLine}</p>
        </div>
        <LaptopDrawing />
      </section>

      <div className="today-layout">
        <section className="exercise-list">
          {page.closedNote ? <p className="today-book-note">{page.closedNote}</p> : null}
          {page.slots.map((slot) => (
            <ExerciseBookRow key={slot.id} time={slot.start}>
              {slot.classes.length ? (
                <div className="today-classes">
                  {slot.classes.map((item) => (
                    <ClassCard
                      key={item.id}
                      course={item.course}
                      background={item.background}
                      text={item.text}
                      detail={classDetail(item.room, item.teacher)}
                    />
                  ))}
                </div>
              ) : null}
            </ExerciseBookRow>
          ))}
        </section>

        <aside className="today-side">
          {page.attention.kind === "clear" ? (
            <Card>
              <p>{page.attention.sentence}</p>
            </Card>
          ) : (
            <section className="attention-card">
              <p>{page.attention.sentence}</p>
              {page.attention.more && page.attention.moreHref ? (
                <p>
                  <Link href={page.attention.moreHref}>{page.attention.more}</Link>
                </p>
              ) : null}
              <Link className="main-button" href={page.attention.href}>
                {page.attention.button}
              </Link>
            </section>
          )}
          {page.holiday ? (
            <Card>
              <p>{page.holiday.sentence}</p>
              <p>
                <Link href={page.holiday.href}>Open Holidays</Link>
              </p>
            </Card>
          ) : null}
          {page.requests.map((request) => (
            <Card key={request.teacher}>
              <p>{request.sentence}</p>
              <ul className="plain-list">
                {request.classes.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </Card>
          ))}
        </aside>
      </div>
    </AppShell>
  );
}

function LaptopDrawing() {
  return (
    <svg className="welcome-drawing" viewBox="0 0 120 80" aria-hidden="true">
      <rect x="18" y="10" width="84" height="50" rx="6" fill="white" opacity="0.9" />
      <rect x="26" y="18" width="68" height="34" rx="3" fill="#dbe4ff" />
      <rect x="10" y="60" width="100" height="8" rx="3" fill="white" opacity="0.8" />
    </svg>
  );
}
