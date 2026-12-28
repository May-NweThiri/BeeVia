import type { Metadata } from "next";
import Link from "next/link";
import { approveMovesAction, removeHolidayAction, saveMyCalendarAction } from "@/app/holidays/actions";
import { ConfirmYearForm, HolidayEditForm, LoadDraftForm } from "@/components/HolidayForms";
import { MainButton } from "@/components/MainButton";
import { MessageBar } from "@/components/MessageBar";
import { PageTitle } from "@/components/PageTitle";
import { canWrite, requireSchool } from "@/lib/access";
import { AREA_LEARN, AREA_MANAGE, AREA_TEACH } from "@/lib/brand";
import { monthCells, monthTitle, shiftMonth, todayInZone } from "@/lib/holiday-dates";
import { calendarNote, readHolidayPage } from "@/lib/holiday-read";
import { readSchoolIdentity } from "@/lib/setup-read";
import { AppShell } from "@/lib/shell";
import { WEEKDAYS } from "@/lib/weekdays";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const actor = await requireSchool();
  const title = actor.role === "teacher" ? AREA_TEACH : actor.role === "student" ? AREA_LEARN : AREA_MANAGE;
  return { title };
}

export default async function HolidaysPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string }>;
}) {
  const actor = await requireSchool();
  const params = await searchParams;
  const identity = await readSchoolIdentity(actor);
  const today = todayInZone(identity?.time_zone ?? "Asia/Yangon");
  const year = Number(params.year) || Number(today.slice(0, 4));
  const month = Number(params.month) || Number(today.slice(5, 7));
  const page = await readHolidayPage(actor, year, month);
  const previous = shiftMonth(year, month, -1);
  const next = shiftMonth(year, month, 1);
  const area = actor.role === "teacher" ? "teach" : actor.role === "student" ? "learn" : "manage";
  const admin = actor.role === "admin";
  const writable = admin && canWrite(actor);
  const byDate = new Map(page.days.map((day) => [day.date, day]));

  return (
    <AppShell actor={actor} area={area}>
      {admin && !page.yearConfirmed ? (
        <MessageBar>{`Check the ${year} holidays before planning classes.`}</MessageBar>
      ) : null}
      <div className="holiday-layout">
        <section>
          <div className="holiday-month-bar">
            <Link className="choice-button" href={`/holidays?year=${previous.year}&month=${previous.month}`}>
              Previous
            </Link>
            <PageTitle title={monthTitle(year, month)} />
            <Link className="choice-button" href={`/holidays?year=${next.year}&month=${next.month}`}>
              Next
            </Link>
          </div>
          <div className="card holiday-calendar">
            <div className="holiday-weekdays">
              {WEEKDAYS.map((day) => (
                <div key={day.n}>{day.label.slice(0, 3)}</div>
              ))}
            </div>
            <div className="holiday-grid">
              {monthCells(year, month).map((cell, index) => {
                const day = cell.date ? byDate.get(cell.date) : null;
                return (
                  <div
                    key={cell.date ?? `empty-${index}`}
                    className={`holiday-day holiday-day-${day?.kind ?? "empty"}`}
                  >
                    {day ? (
                      <>
                        <strong>{day.day}</strong>
                        {day.names.map((name) => (
                          <span key={name}>{name}</span>
                        ))}
                      </>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
        <aside className="holiday-side">
          <form action={saveMyCalendarAction} className="auth-form">
            <label>
              Show holidays for
              <select name="region" defaultValue={page.myRegion}>
                {page.regions.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <MainButton type="submit">Show</MainButton>
          </form>
          <p>{calendarNote(page.schoolRegion, page.myRegion)}</p>
          <ul className="holiday-key">
            <li>
              <span className="holiday-swatch holiday-day-school" /> School holiday
            </li>
            <li>
              <span className="holiday-swatch holiday-day-closed" /> Closed weekday
            </li>
            <li>
              <span className="holiday-swatch holiday-day-other" /> Another region&apos;s holiday
            </li>
            <li>
              <span className="holiday-swatch holiday-day-normal" /> Normal day
            </li>
          </ul>
        </aside>
      </div>

      {admin ? (
        <section className="holiday-admin">
          <h2 className="section-title">Holiday list</h2>
          <p>The draft is only a starting list. Check every day before you confirm the year.</p>
          <LoadDraftForm regions={page.regions} region={page.schoolRegion} year={year} disabled={!writable} />
          {page.yearLoaded && !page.yearConfirmed ? <ConfirmYearForm year={year} disabled={!writable} /> : null}
          {page.yearConfirmed ? <p>This year is confirmed.</p> : null}
          <h2 className="section-title">Add a holiday</h2>
          <HolidayEditForm disabled={!writable} />
          <ul className="setup-list">
            {page.holidays.map((holiday) => (
              <li key={holiday.id} className="card holiday-admin-row">
                <HolidayEditForm holiday={holiday} disabled={!writable} />
                <form action={removeHolidayAction}>
                  <input type="hidden" name="id" value={holiday.id} />
                  <button type="submit" className="text-button" disabled={!writable}>
                    Remove
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {admin && page.moves.length > 0 ? (
        <section className="holiday-admin">
          <h2 className="section-title">Classes on a holiday</h2>
          <p>These classes are still on the old dates. Nothing moves until you approve.</p>
          <ul className="plain-list">
            {page.moves.map((move) => (
              <li key={move.id}>
                {move.batch}
                {move.teacher ? ` with ${move.teacher}` : ""}
                {move.room ? ` in ${move.room}` : ""} on {move.from_date}
                {move.start_time ? ` at ${move.start_time.slice(0, 5)}` : ""}. Suggested date: {move.suggested_date}.
              </li>
            ))}
          </ul>
          <form action={approveMovesAction}>
            <MainButton type="submit" disabled={!writable}>
              Approve these moves
            </MainButton>
          </form>
        </section>
      ) : null}
    </AppShell>
  );
}
