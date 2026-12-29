import type { Metadata } from "next";
import Link from "next/link";
import { BackLink } from "@/components/BackLink";
import { ClassChoiceForm } from "@/components/ClassChoiceForm";
import { FindFreeSave } from "@/components/FindFreeSave";
import { MessageBar } from "@/components/MessageBar";
import { PageTitle } from "@/components/PageTitle";
import { Refused } from "@/components/Refused";
import { canWrite, firstPage, requireAdmin } from "@/lib/access";
import { AREA_MANAGE } from "@/lib/brand";
import { findFreeHref, pageLink, readFindFreePage } from "@/lib/find-free-page";
import { dayLabel, timetableHref } from "@/lib/timetable";
import { todayInZone } from "@/lib/holiday-dates";
import { readSchoolIdentity } from "@/lib/setup-read";
import { AppShell } from "@/lib/shell";

export const instant = false;
export const metadata: Metadata = { title: AREA_MANAGE };

export default async function FindFreePage({
  searchParams,
}: {
  searchParams: Promise<{
    week?: string;
    room?: string;
    version?: string;
    date?: string;
    slot?: string;
    batch?: string;
    session?: string;
    scope?: string;
    days?: string;
    teacher?: string;
    freeRoom?: string;
  }>;
}) {
  const { actor, allowed } = await requireAdmin();
  if (!allowed) {
    return (
      <AppShell actor={actor} area={actor.role === "teacher" ? "teach" : "learn"}>
        <Refused href={firstPage(actor)} />
      </AppShell>
    );
  }

  const params = await searchParams;
  const identity = await readSchoolIdentity(actor);
  const today = todayInZone(identity?.time_zone ?? "Asia/Yangon");
  const page = await readFindFreePage(actor, { ...params, today });
  const writable = canWrite(actor);

  return (
    <AppShell actor={actor} area="manage">
      <PageTitle title="Who is free?" />
      <BackLink
        href={
          page.returnRoom
            ? timetableHref({
                week: page.week,
                room: page.returnRoom,
                version: page.version,
              })
            : "/timetable"
        }
      >
        Back
      </BackLink>
      <p className="find-free-quiet">{page.saveTarget}</p>

      <ClassChoiceForm
        key={page.classChoice?.batchId ?? "none"}
        week={page.week}
        room={page.returnRoom}
        version={page.version}
        date={page.date}
        slot={page.slotId}
        scope={page.scope}
        sessionId={page.sessionId}
        batchId={page.classChoice?.batchId ?? ""}
        classes={page.classes}
      />

      <section>
        <h2 className="section-title">Day</h2>
        <div className="choice-row">
          <Link className="choice-button" href={pageLink(page, { week: page.previousWeek, date: "" })}>
            Previous week
          </Link>
          {page.dayButtons.map((day) => (
            <Link
              key={day.date}
              className={`choice-button ${page.date === day.date ? "choice-button-selected" : ""}`}
              href={pageLink(page, { date: day.date, week: page.week })}
            >
              {day.label}
            </Link>
          ))}
          <Link className="choice-button" href={pageLink(page, { week: page.nextWeek, date: "" })}>
            Next week
          </Link>
        </div>
      </section>

      <section>
        <h2 className="section-title">Start time</h2>
        <div className="choice-row">
          {page.slots.map((slot) => (
            <Link
              key={slot.id}
              className={`choice-button ${page.slotId === slot.id ? "choice-button-selected" : ""}`}
              href={pageLink(page, { slot: slot.id })}
            >
              {slot.label}
            </Link>
          ))}
        </div>
      </section>

      <section>
        <div className="choice-row">
          <Link
            className={`choice-button ${page.scope === "once" ? "choice-button-selected" : ""}`}
            href={pageLink(page, { scope: "once" })}
          >
            This date only
          </Link>
          <Link
            className={`choice-button ${page.scope === "every" ? "choice-button-selected" : ""}`}
            href={pageLink(page, { scope: "every" })}
          >
            Every week for this batch
          </Link>
        </div>
        {page.scope === "every" ? (
          <div className="choice-row find-free-days">
            {page.weekdayButtons.map((day) => {
              const selected = page.weekdays.includes(day.n);
              const next = selected ? page.weekdays.filter((item) => item !== day.n) : [...page.weekdays, day.n];
              return (
                <Link
                  key={day.n}
                  className={`choice-button ${selected ? "choice-button-selected" : ""}`}
                  href={pageLink(page, { days: next.sort((a, b) => a - b).join(","), scope: "every" })}
                >
                  {day.label}
                </Link>
              );
            })}
          </div>
        ) : null}
        {page.scope === "every" && page.classChoice && page.weekdays.length !== page.daysNeeded ? (
          <p>{`Choose ${page.daysNeeded} ${page.daysNeeded === 1 ? "day" : "days"}.`}</p>
        ) : null}
        {page.scope === "every" && page.firstDate && page.lastDate ? (
          <p>
            First class {dayLabel(page.firstDate)}. Last class {dayLabel(page.lastDate)}.
            {page.skippedHolidays.length ? ` Skipped ${page.skippedHolidays.join(", ")}.` : ""}
          </p>
        ) : null}
      </section>

      {page.holidayNote ? <MessageBar>{page.holidayNote}</MessageBar> : <FreeChoices page={page} writable={writable} />}
      <p className="find-free-start-again">
        <Link
          className="choice-button"
          href={findFreeHref({ week: page.week, room: page.returnRoom, version: page.version })}
        >
          Start again
        </Link>
      </p>
    </AppShell>
  );
}

function FreeChoices({ page, writable }: { page: Awaited<ReturnType<typeof readFindFreePage>>; writable: boolean }) {
  return (
    <>
      <div className="find-free-lists">
        <section>
          <h2 className="section-title">Free teachers</h2>
          <ul className="find-free-rows">
            {page.freeTeachers.map((teacher) => (
              <li key={teacher.id}>
                <Link
                  className={`find-free-row ${page.teacherId === teacher.id ? "find-free-row-selected" : ""}`}
                  href={pageLink(page, { teacher: teacher.id })}
                >
                  <span>{teacher.name}</span>
                  <span>{teacher.course}</span>
                </Link>
              </li>
            ))}
          </ul>
          {page.teacherNote ? <p className="find-free-quiet">{page.teacherNote}</p> : null}
        </section>
        <section>
          <h2 className="section-title">Free rooms</h2>
          <ul className="find-free-rows">
            {page.freeRooms.map((room) => (
              <li key={room.id}>
                <Link
                  className={`find-free-row ${page.freeRoomId === room.id ? "find-free-row-selected" : ""}`}
                  href={pageLink(page, { freeRoom: room.id })}
                >
                  <span>{room.name}</span>
                  <span>{room.seats} seats</span>
                </Link>
              </li>
            ))}
          </ul>
          {page.roomNote ? <p className="find-free-quiet">{page.roomNote}</p> : null}
        </section>
      </div>

      <FindFreeSave
        key={`${page.date}-${page.slotId}-${page.teacherId}-${page.freeRoomId}-${page.scope}-${page.weekdays.join(",")}`}
        teacherChosen={Boolean(page.teacherId)}
        roomChosen={Boolean(page.freeRoomId)}
        noTeacherFree={page.noTeacherFree}
        sentence={page.sentence}
        saveTarget={page.saveTarget}
        nearby={page.nearby}
        canSave={writable && Boolean(page.classChoice)}
        fields={{
          version: page.version,
          versionId: page.versionId ?? "",
          batchId: page.classChoice?.batchId ?? "",
          teacherId: page.teacherId,
          freeRoomId: page.freeRoomId,
          slotId: page.slotId,
          date: page.date,
          sessionId: page.sessionId ?? "",
          movedDate: page.movedDate ?? "",
          movedSlotId: page.movedSlotId ?? "",
          scope: page.scope,
          weekdays: page.weekdays.join(","),
        }}
      />
    </>
  );
}
