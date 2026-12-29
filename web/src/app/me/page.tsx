import type { Metadata } from "next";
import { saveAvailabilityAction } from "@/app/me/actions";
import { PhoneShell } from "@/components/PhoneShell";
import { Refused } from "@/components/Refused";
import { firstPage, requireTeacher } from "@/lib/access";
import { AREA_TEACH } from "@/lib/brand";
import { readOwnTeacher } from "@/lib/saves";
import { AppShell } from "@/lib/shell";
import { readTeachPage, type TeachClass } from "@/lib/teach-read";

export const instant = false;
export const metadata: Metadata = { title: AREA_TEACH };

export default async function MePage({
  searchParams,
}: {
  searchParams: Promise<{ teacher?: string; saved?: string; message?: string }>;
}) {
  const { actor, allowed } = await requireTeacher();
  if (!allowed) {
    return (
      <AppShell actor={actor} area={actor.role === "admin" ? "manage" : "learn"}>
        <Refused href={firstPage(actor)} />
      </AppShell>
    );
  }

  const params = await searchParams;
  const teacher = await readOwnTeacher(actor);
  if (params.teacher && teacher && params.teacher !== teacher.id) {
    return (
      <PhoneShell actor={actor} area="teach">
        <Refused href={firstPage(actor)} />
      </PhoneShell>
    );
  }

  const page = await readTeachPage(actor);
  if (!page) {
    return (
      <PhoneShell actor={actor} area="teach">
        <p>Your teacher record is not ready yet.</p>
      </PhoneShell>
    );
  }

  return (
    <PhoneShell actor={actor} area="teach">
      <section className="phone-band phone-band-teach">
        <span className="phone-icon" aria-hidden="true">
          <ChecklistIcon />
        </span>
        <div>
          <h1>{page.greeting}</h1>
          <p>{page.dateLine}</p>
        </div>
      </section>

      <section>
        <h2 className="section-title">Your classes today</h2>
        {page.todayClasses.length ? (
          <ClassBook classes={page.todayClasses} />
        ) : (
          <div className="card">
            <p>You have no classes today.</p>
            {page.nextClass ? (
              <p>
                Next class: {page.nextClass.course}, {page.nextClass.start}, {page.nextClass.room}.
              </p>
            ) : (
              <p>You have no more classes on the published timetable.</p>
            )}
          </div>
        )}
      </section>

      <details className="phone-more">
        <summary className="choice-button">This week</summary>
        <div className="phone-week">
          {page.week.map((day) => (
            <section key={day.date}>
              <h3>{day.label}</h3>
              {day.classes.length ? <ClassBook classes={day.classes} /> : <p className="quiet">No classes.</p>}
            </section>
          ))}
        </div>
      </details>

      <section>
        <h2 className="section-title">Days you can teach</h2>
        {page.requestNote ? <p className="message-bar">{page.requestNote}</p> : null}
        <form action={saveAvailabilityAction}>
          <div className="day-grid">
            {page.days.map((day) => (
              <label key={day.n} className="day-choice">
                <input type="checkbox" name="day" value={day.n} defaultChecked={day.selected} disabled={!page.canSave} />
                {day.label}
              </label>
            ))}
          </div>
          <button className="teach-save" type="submit" disabled={!page.canSave}>
            {params.saved ? "Saved" : "Save"}
          </button>
        </form>
        {params.message ? <p className="form-message">{params.message}</p> : null}
      </section>
    </PhoneShell>
  );
}

function ClassBook({ classes }: { classes: TeachClass[] }) {
  return (
    <div className="exercise-list">
      {classes.map((item) => (
        <div key={item.id} className="exercise-row">
          <div className="exercise-time">{item.start}</div>
          <div className="exercise-body">
            <article className="class-card" style={{ background: item.background, color: item.text }}>
              <p className="class-card-course">{item.course}</p>
              <p>{item.room}</p>
            </article>
          </div>
        </div>
      ))}
    </div>
  );
}

function ChecklistIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28">
      <rect x="6" y="4" width="16" height="20" rx="2" fill="currentColor" />
      <rect x="10" y="9" width="8" height="2" fill="white" />
      <rect x="10" y="14" width="8" height="2" fill="white" />
    </svg>
  );
}
