import type { Metadata } from "next";
import Link from "next/link";
import {
  buildTimetableAction,
  cancelBuildAction,
  cancelClassAction,
  lockClassAction,
  publishDraftAction,
  startDraftAction,
} from "@/app/timetable/actions";
import { BackLink } from "@/components/BackLink";
import { ClassCard } from "@/components/ClassCard";
import { JobWatch } from "@/components/JobWatch";
import { MainButton } from "@/components/MainButton";
import { PageTitle } from "@/components/PageTitle";
import { Refused } from "@/components/Refused";
import { RoomSelect } from "@/components/RoomSelect";
import { canWrite, firstPage, requireAdmin } from "@/lib/access";
import { AREA_MANAGE } from "@/lib/brand";
import { todayInZone } from "@/lib/holiday-dates";
import { readSchoolIdentity } from "@/lib/setup-read";
import { AppShell } from "@/lib/shell";
import { dayLabel, findFreeHref, timetableHref } from "@/lib/timetable";
import { pageHref, readTimetablePage, type TimetableDay, type TimetablePageData } from "@/lib/timetable-read";
import { jobSentence, readLatestJob } from "@/lib/timetable-jobs";

export const instant = false;
export const metadata: Metadata = { title: AREA_MANAGE };

export default async function TimetablePage({
  searchParams,
}: {
  searchParams: Promise<{
    week?: string;
    room?: string;
    version?: string;
    day?: string;
    session?: string;
    publish?: string;
    cancel?: string;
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
  const page = await readTimetablePage(actor, { ...params, today });
  const job = await readLatestJob(actor);
  const writable = canWrite(actor);
  const draft = page.version === "draft";
  const building = job?.status === "waiting" || job?.status === "running";

  return (
    <AppShell actor={actor} area="manage">
      <div className="timetable-top">
        <div className="choice-row">
          <Link
            className={`choice-button ${page.version === "published" ? "choice-button-selected" : ""}`}
            href={pageHref(page, { version: "published" })}
          >
            Published
          </Link>
          {page.draftId ? (
            <Link
              className={`choice-button ${draft ? "choice-button-selected" : ""}`}
              href={pageHref(page, { version: "draft" })}
            >
              Draft
            </Link>
          ) : (
            <form action={startDraftAction}>
              <HiddenView page={page} />
              <button type="submit" className="choice-button" disabled={!writable}>
                Draft
              </button>
            </form>
          )}
          {draft && writable ? (
            <Link className="choice-button" href={pageHref(page, { publish: true })}>
              Publish
            </Link>
          ) : null}
          {writable ? (
            <Link className="choice-button" href="/add-class">
              Add class
            </Link>
          ) : null}
          {writable ? (
            <Link className="main-button" href="/build">
              Build timetable
            </Link>
          ) : null}
          {writable ? (
            <form action={buildTimetableAction}>
              <HiddenView page={page} />
              <button type="submit" className="choice-button" disabled={building}>
                Build automatically
              </button>
            </form>
          ) : null}
          {building && writable ? (
            <form action={cancelBuildAction}>
              <HiddenView page={page} />
              <button type="submit" className="choice-button">
                Cancel
              </button>
            </form>
          ) : null}
        </div>
      </div>
      {!page.publishedId && !page.draftId ? (
        <p className="message-bar">This school has no timetable yet. Add rooms and classes first.</p>
      ) : null}
      {!draft && page.draftId ? (
        <p className="message-bar">
          New classes are on the draft. <Link href={pageHref(page, { version: "draft" })}>Open the draft</Link>
        </p>
      ) : null}
      <JobWatch active={building} />

      <div className="timetable-heading">
        <div>
          <PageTitle title={page.room?.name ?? "Timetable"} />
          <p className="timetable-week-label">{page.weekLabel}</p>
          <div className="choice-row">
            <Link className="choice-button" href={pageHref(page, { week: page.previousWeek })}>
              Previous week
            </Link>
            <Link className="choice-button" href={pageHref(page, { week: page.nextWeek })}>
              Next week
            </Link>
            <Link className="choice-button" href={pageHref(page, { week: page.thisWeek })}>
              This week
            </Link>
          </div>
        </div>
        {page.roomButtons ? (
          <div className="timetable-rooms">
            {page.rooms.map((room) => (
              <Link
                key={room.id}
                className={`timetable-room ${page.room?.id === room.id ? "timetable-room-selected" : ""}`}
                href={pageHref(page, { room: room.id })}
                aria-label={room.name}
                aria-current={page.room?.id === room.id ? "page" : undefined}
              >
                {room.number}
              </Link>
            ))}
          </div>
        ) : page.room ? (
          <RoomSelect rooms={page.rooms} roomId={page.room.id} week={page.week} version={page.version} />
        ) : null}
      </div>

      {page.detail ? (
        <ClassPanel page={page} writable={writable} confirming={params.cancel === "1"} />
      ) : null}

      <div className="card timetable-card">
        <div className="timetable-week">
          <WeekGrid page={page} />
        </div>
        <div className="timetable-phone">
          <div className="choice-row timetable-days">
            {page.days.map((day) => (
              <Link
                key={day.date}
                className={`choice-button ${page.phoneDay === day.date ? "choice-button-selected" : ""}`}
                href={pageHref(page, { day: day.date })}
              >
                {day.weekday.slice(0, 3)} {day.dayNumber}
              </Link>
            ))}
          </div>
          <DayList page={page} day={page.days.find((item) => item.date === page.phoneDay) ?? page.days[0]} />
        </div>
      </div>
      <p className="timetable-hint">Press any free space to find a teacher for it.</p>
      {jobSentence(job?.status ?? null) ? <p>{jobSentence(job?.status ?? null)}</p> : null}
      {job?.status === "failed" && job.errorMessage ? <p>{job.errorMessage}</p> : null}
      {job?.status === "finished" && job.result ? (
        <section className="card timetable-panel">
          <h2 className="section-title">{job.result.summary}</h2>
          {job.result.unplaced.length ? (
            <ul className="timetable-unplaced">
              {job.result.unplaced.map((item) => (
                <li key={item.batchId}>
                  <span>
                    {item.code}: {item.reason}
                  </span>
                  <Link className="choice-button" href={`/build?batch=${item.batchId}&version=draft`}>
                    Edit
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p>Every batch has a place.</p>
          )}
          <h2 className="section-title">What changed</h2>
          {job.result.changes.length ? (
            <ul className="plain-list">
              {job.result.changes.map((sentence) => (
                <li key={sentence}>{sentence}</li>
              ))}
            </ul>
          ) : (
            <p>Nothing changed from the timetable it started from.</p>
          )}
          <p>You can lock classes and build again, or publish.</p>
        </section>
      ) : null}
      {page.publishChanges ? (
        <section className="card timetable-panel">
          <h2 className="section-title">What will change</h2>
          {page.publishChanges.length ? (
            <ul className="plain-list">
              {page.publishChanges.map((change) => (
                <li key={change.sentence}>{change.sentence}</li>
              ))}
            </ul>
          ) : (
            <p>Nothing will change.</p>
          )}
          <div className="choice-row">
            <form action={publishDraftAction}>
              <HiddenView page={page} />
              <input type="hidden" name="versionId" value={page.versionId ?? ""} />
              <MainButton type="submit" disabled={!writable}>
                Publish
              </MainButton>
            </form>
            <Link className="choice-button" href={pageHref(page)}>
              Keep the draft
            </Link>
          </div>
        </section>
      ) : null}
    </AppShell>
  );
}

function HiddenView({ page }: { page: TimetablePageData }) {
  return (
    <>
      <input type="hidden" name="week" value={page.week} />
      <input type="hidden" name="room" value={page.room?.id ?? ""} />
      <input type="hidden" name="version" value={page.version} />
      <input type="hidden" name="day" value={page.phoneDay} />
    </>
  );
}

function WeekGrid({ page }: { page: TimetablePageData }) {
  return (
    <div className="timetable-grid">
      <div className="timetable-head">
        <div className="timetable-time" />
        {page.days.map((day) => (
          <div key={day.date} className={columnClass(day)}>
            <strong>{day.weekday}</strong>
            <span>{day.dayNumber}</span>
            {day.holidayName ? <span>{day.holidayName}</span> : day.closed ? <span>Closed</span> : null}
          </div>
        ))}
      </div>
      {page.slots.map((slot, slotIndex) => (
        <div key={slot.id} className="timetable-row">
          <div className="timetable-time">{slot.label}</div>
          {page.days.map((day) => (
            <div key={day.date} className={columnClass(day)}>
              <Cell page={page} day={day} slotIndex={slotIndex} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function DayList({ page, day }: { page: TimetablePageData; day?: TimetableDay }) {
  if (!day) return <p>There is no timetable yet.</p>;
  return (
    <div className={columnClass(day)}>
      <p className="timetable-phone-day">
        {day.weekday} {day.dayNumber}
        {day.holidayName ? ` · ${day.holidayName}` : day.closed ? " · Closed" : ""}
      </p>
      {page.slots.map((slot, slotIndex) => (
        <div key={slot.id} className="timetable-phone-row">
          <div className="timetable-time">{slot.label}</div>
          <Cell page={page} day={day} slotIndex={slotIndex} />
        </div>
      ))}
    </div>
  );
}

function Cell({
  page,
  day,
  slotIndex,
}: {
  page: TimetablePageData;
  day: TimetableDay;
  slotIndex: number;
}) {
  const cell = day.cells[slotIndex];
  if (!cell || cell.kind === "blocked") return null;
  if (cell.kind === "class") {
    return (
      <Link
        className="timetable-class"
        href={pageHref(page, { session: cell.session.id, day: day.date })}
      >
        <ClassCard
          course={cell.session.course}
          background={cell.session.background}
          text={cell.session.text}
          detail={cell.session.teacher}
        />
      </Link>
    );
  }
  return (
    <Link className="timetable-free" href={cell.href}>
      Free
    </Link>
  );
}

function ClassPanel({
  page,
  writable,
  confirming,
}: {
  page: TimetablePageData;
  writable: boolean;
  confirming: boolean;
}) {
  const detail = page.detail!;
  const closeHref = pageHref(page, { day: page.phoneDay });
  const moveHref = findFreeHref({
    week: page.week,
    room: page.room?.id ?? "",
    version: page.version,
    session: detail.id,
  });
  const batchHref = findFreeHref({
    week: page.week,
    room: page.room?.id ?? "",
    version: page.version,
    batch: detail.batchId,
  });
  const students = detail.students.length
    ? detail.students.join(", ")
    : `${detail.expectedStudents} students`;

  return (
    <section className="card timetable-panel">
      <h2 className="section-title">{detail.course}</h2>
      <p>Batch {detail.batchCode}</p>
      <p>{detail.teacher === "No teacher yet" ? "No teacher yet" : `${detail.teacher} is teaching.`}</p>
      <p>
        {detail.room} on {dayLabel(detail.date)} at {detail.time}.
      </p>
      <p>Dates: {detail.dates.map(dayLabel).join(", ")}.</p>
      <p>Students: {students}.</p>
      {confirming ? (
        <div className="choice-row">
          <p>Cancel this class on {dayLabel(detail.date)}?</p>
          <form action={cancelClassAction}>
            <HiddenView page={page} />
            <input type="hidden" name="session" value={detail.id} />
            <MainButton type="submit" disabled={!writable}>
              Yes, cancel this class
            </MainButton>
          </form>
          <Link className="choice-button" href={pageHref(page, { session: detail.id, day: page.phoneDay })}>
            Keep this class
          </Link>
        </div>
      ) : (
        <div className="choice-row">
          <Link className="choice-button" href={`/build?batch=${detail.batchId}&version=${page.version}`}>
            Edit this class
          </Link>
          <Link className="choice-button" href={moveHref}>
            Move this class
          </Link>
          <Link className="choice-button" href={batchHref}>
            Change every class in this batch
          </Link>
          <Link
            className="choice-button"
            href={timetableHref({
              week: page.week,
              room: page.room?.id ?? "",
              version: page.version,
              day: page.phoneDay,
              session: detail.id,
              cancel: true,
            })}
          >
            Cancel this class
          </Link>
          {page.version === "draft" ? (
            <form action={lockClassAction}>
              <HiddenView page={page} />
              <input type="hidden" name="session" value={detail.id} />
              <input type="hidden" name="batchId" value={detail.batchId} />
              <input type="hidden" name="locked" value={detail.locked ? "0" : "1"} />
              <button type="submit" className="choice-button" disabled={!writable}>
                {detail.locked ? "Unlock this class" : "Lock this class"}
              </button>
            </form>
          ) : null}
        </div>
      )}
      <BackLink href={closeHref}>Back</BackLink>
    </section>
  );
}

function columnClass(day: TimetableDay) {
  return day.closed || day.holidayName ? "timetable-col timetable-col-blocked" : "timetable-col";
}
