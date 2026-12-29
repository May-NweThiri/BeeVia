import type { Metadata } from "next";
import Link from "next/link";
import { approveMovesAction, removeHolidayAction, saveMyCalendarAction } from "@/app/holidays/actions";
import { BackLink } from "@/components/BackLink";
import { ConfirmOfficialDayForm, HolidayEditForm, LoadDraftForm } from "@/components/HolidayForms";
import { MainButton } from "@/components/MainButton";
import { MessageBar } from "@/components/MessageBar";
import { PageTitle } from "@/components/PageTitle";
import { canWrite, requireSchool } from "@/lib/access";
import { AREA_LEARN, AREA_MANAGE, AREA_TEACH } from "@/lib/brand";
import { MONTHS, monthCells, monthTitle, shiftMonth, todayInZone } from "@/lib/holiday-dates";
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
  const backHref = actor.role === "teacher" ? "/me" : actor.role === "student" ? "/my-class" : "/setup";
  const byDate = new Map(page.days.map((day) => [day.date, day]));

  return (
    <AppShell actor={actor} area={area}>
      {admin && !page.yearConfirmed ? (
        <MessageBar>{`Check the ${year} holidays before planning classes.`}</MessageBar>
      ) : null}
      <BackLink href={backHref}>Back</BackLink>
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
          {page.schoolRegion === "MM" && !page.officialAvailable ? (
            <p>The official Myanmar list for {year} is not available yet.</p>
          ) : null}
          {page.schoolRegion === "MM" && year === 2027 ? (
            <p>Dates for Eid al-Adha and Deepavali have not been announced yet.</p>
          ) : null}
          <ul className="holiday-key">
            <li>
              <span className="holiday-swatch holiday-day-school" /> School holiday
            </li>
            {page.days.some((day) => day.kind === "public") ? (
              <li>
                <span className="holiday-swatch holiday-day-public" /> Not confirmed by the school
              </li>
            ) : null}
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
        <section className="holiday-admin" key={year}>
          <h2 className="section-title">Holiday list</h2>
          {page.additions.length > 0 ? (
            <details>
              <summary>Review {year} Myanmar public holidays missing from the school list ({page.additions.length})</summary>
              <ul className="setup-list">
                {page.additions.map(({ date, name }) => (
                  <li key={`${date}-${name}`} className="card holiday-admin-row">
                    <p>
                      <time dateTime={date}>{Number(date.slice(8))} {MONTHS[Number(date.slice(5, 7)) - 1]}</time> — {name}
                    </p>
                    <ConfirmOfficialDayForm year={year} date={date} name={name} disabled={!writable} />
                  </li>
                ))}
              </ul>
              <p>Confirm a day to add it to the school list. Classes stay in place until you approve moves.</p>
            </details>
          ) : null}
          {!page.yearConfirmed ? <p>Load the draft list, check each day, and confirm the days that are right.</p> : null}
          <LoadDraftForm regions={page.regions} region={page.schoolRegion} year={year} disabled={!writable} />
          {page.yearConfirmed ? <p>Every holiday on the school list for {year} is confirmed.</p> : null}
          <h2 className="section-title">Add a holiday</h2>
          <HolidayEditForm disabled={!writable} />
          <ul className="setup-list">
            {page.holidays.map((holiday) => (
              <li key={holiday.id} className="card holiday-admin-row">
                {holiday.confirmed ? null : <p className="quiet holiday-status">Not confirmed yet.</p>}
                <HolidayEditForm
                  key={`${holiday.id}:${holiday.confirmed}`}
                  holiday={holiday}
                  disabled={!writable}
                  remove={
                    holiday.confirmed ? null : (
                      <button
                        type="submit"
                        className="choice-button"
                        formAction={removeHolidayAction}
                        disabled={!writable}
                      >
                        Remove
                      </button>
                    )
                  }
                />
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
