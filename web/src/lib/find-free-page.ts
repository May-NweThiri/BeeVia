import "server-only";
import type { Actor } from "./access";
import { withActorSchool } from "./access";
import { addDays } from "./holiday-dates";
import { clockTime } from "./setup-read";
import { dayLabel, parseVersion, parseWeek, weekDates, type TimetableVersionKind } from "./timetable";
import { isoWeekday, WEEKDAYS, weekdayName } from "./weekdays";
import { makeSessionDates, weekStart } from "@/scheduling/dates";
import { findFree } from "@/scheduling/find-free";
import { problemSentence } from "@/scheduling/messages";
import { readSchedulingSnapshot } from "@/scheduling/db";
import type { BusyTeacher, RoomInUse } from "@/scheduling/find-free";
import type { RoomInfo } from "@/scheduling/types";

export type FindFreeScope = "once" | "every";

export type FindFreeClassChoice = {
  id: string;
  label: string;
  batchId: string;
  sessionId: string | null;
  courseId: string;
  courseName: string;
  sessionsPerWeek: number;
  students: number;
  startDate: string;
  totalSessions: number;
};

export type FindFreeTeacherRow = {
  id: string;
  name: string;
  course: string;
  forCourse: boolean;
};

export type NearbyTime = {
  date: string;
  slotId: string;
  label: string;
  href: string;
};

export type FindFreePageData = {
  week: string;
  previousWeek: string;
  nextWeek: string;
  version: TimetableVersionKind;
  versionId: string | null;
  returnRoom: string;
  date: string;
  slotId: string;
  slotStart: string;
  scope: FindFreeScope;
  weekdays: number[];
  daysNeeded: number;
  classChoice: FindFreeClassChoice | null;
  classes: FindFreeClassChoice[];
  dayButtons: { date: string; label: string }[];
  slots: { id: string; label: string; start: string }[];
  weekdayButtons: { n: number; label: string }[];
  freeTeachers: FindFreeTeacherRow[];
  freeRooms: RoomInfo[];
  holidayNote: string;
  teacherNote: string;
  roomNote: string;
  firstDate: string | null;
  lastDate: string | null;
  skippedHolidays: string[];
  nearby: NearbyTime[];
  noTeacherFree: boolean;
  sentence: string | null;
  saveTarget: string;
  teacherId: string;
  freeRoomId: string;
  sessionId: string | null;
  movedDate: string | null;
  movedSlotId: string | null;
};

export function findFreeHref(query: {
  week: string;
  room: string;
  version: string;
  date?: string;
  slot?: string;
  batch?: string;
  session?: string;
  scope?: string;
  days?: string;
  teacher?: string;
  freeRoom?: string;
  saved?: boolean;
}) {
  const params = new URLSearchParams();
  params.set("week", query.week);
  params.set("room", query.room);
  params.set("version", query.version);
  if (query.date) params.set("date", query.date);
  if (query.slot) params.set("slot", query.slot);
  if (query.batch) params.set("batch", query.batch);
  if (query.session) params.set("session", query.session);
  if (query.scope) params.set("scope", query.scope);
  if (query.days) params.set("days", query.days);
  if (query.teacher) params.set("teacher", query.teacher);
  if (query.freeRoom) params.set("freeRoom", query.freeRoom);
  if (query.saved) params.set("saved", "1");
  return `/find-free?${params.toString()}`;
}

export function busyTeacherNote(busy: BusyTeacher[]) {
  const sentences: string[] = [];
  for (const teacher of busy) {
    const seen = new Set<string>();
    for (const problem of teacher.problems) {
      if (problem.code === "teacher_cannot_teach_course") continue;
      const text = problemSentence(problem);
      if (seen.has(text)) continue;
      seen.add(text);
      sentences.push(text);
    }
  }
  return sentences.join(" ");
}

export function roomsInUseNote(rooms: RoomInUse[], small: string[]) {
  const names = [...new Set(rooms.map((room) => room.name))];
  const parts = [];
  if (names.length) parts.push(`In use: ${names.join(", ")}.`);
  parts.push(...small);
  return parts.join(" ");
}

export function classSentence(input: {
  course: string;
  teacher: string;
  room: string;
  date: string;
  start: string;
}) {
  return `${input.course} with ${input.teacher}, ${input.room}, ${weekdayName(isoWeekday(input.date))} ${dayLabel(input.date)} at ${input.start}.`;
}

export async function readFindFreePage(
  actor: Actor & { schoolId: string },
  input: {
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
    today: string;
  },
): Promise<FindFreePageData> {
  const versions = await listVersions(actor);
  const publishedId = versions.find((item) => item.status === "published")?.id ?? null;
  const draftId = versions.find((item) => item.status === "draft")?.id ?? null;
  const requested = parseVersion(input.version);
  const version: TimetableVersionKind = requested === "draft" && draftId ? "draft" : "published";
  const versionId = version === "draft" ? draftId : publishedId;
  const week = parseWeek(input.week, input.today);
  const returnRoom = input.room ?? "";
  const scope: FindFreeScope =
    input.scope === "every" || (input.scope !== "once" && Boolean(input.batch && !input.session)) ? "every" : "once";

  const empty = emptyPage({ week, version, versionId, returnRoom, scope });
  if (!versionId) return empty;

  const snapshot = await readSchedulingSnapshot(actor, versionId);
  const courses = await listCourses(actor);
  const courseById = new Map(courses.map((course) => [course.id, course]));
  const moved = input.session ? await readSession(actor, versionId, input.session) : null;
  const classes = await listClassChoices(actor, versionId, snapshot, courseById, moved);
  const classChoice =
    classes.find((item) => item.sessionId && item.sessionId === input.session) ??
    classes.find((item) => item.batchId === input.batch) ??
    classes.find((item) => item.sessionId && item.batchId === moved?.batchId) ??
    null;

  const closed = new Set(snapshot.settings.closedWeekdays);
  const dayButtons = weekDates(week)
    .filter((date) => !closed.has(isoWeekday(date)))
    .map((date) => ({
      date,
      label: `${WEEKDAYS[isoWeekday(date) - 1].label.slice(0, 3)} ${Number(date.slice(8, 10))}`,
    }));
  const slots = snapshot.slots.map((slot) => ({
    id: slot.id,
    start: clockTime(slot.startTime),
    label: clockTime(slot.startTime),
  }));

  const date =
    (input.date && dayButtons.some((day) => day.date === input.date) ? input.date : null) ??
    (moved && weekDates(week).includes(moved.date) ? moved.date : null) ??
    dayButtons[0]?.date ??
    week;
  const slotId = slots.some((slot) => slot.id === input.slot)
    ? input.slot!
    : moved?.slotId && slots.some((slot) => slot.id === moved.slotId)
      ? moved.slotId
      : (slots[0]?.id ?? "");
  const slot = snapshot.slots.find((item) => item.id === slotId);
  const daysNeeded = classChoice?.sessionsPerWeek ?? 1;
  const weekdays = parseDays(input.days, scope);
  const dates =
    scope === "every" && classChoice && weekdays.length === daysNeeded
      ? makeSessionDates({
          startDate: classChoice.startDate,
          weekdays,
          totalSessions: classChoice.totalSessions,
          closedWeekdays: snapshot.settings.closedWeekdays,
          holidays: snapshot.holidays.map((item) => item.date),
        })
      : date
        ? [date]
        : [];

  const daysReady = scope !== "every" || !classChoice || weekdays.length === daysNeeded;
  const holidayNames = scope === "once" || !classChoice
    ? snapshot.holidays.filter((item) => item.date === date).map((item) => item.name)
    : [];
  const readyForLists = Boolean(slot && date && daysReady && !holidayNames.length);
  const sessionsForFree =
    scope === "once" && classChoice?.sessionId
      ? snapshot.sessions.filter(
          (session) =>
            !(
              session.batchId === classChoice.batchId &&
              session.date === moved?.date &&
              session.slotId === moved?.slotId
            ),
        )
      : scope === "every" && classChoice
        ? snapshot.sessions.filter((session) => session.batchId !== classChoice.batchId)
        : snapshot.sessions;

  const foundAgain =
    readyForLists && slot
      ? findFree({
          dates,
          slot,
          teachers: snapshot.teachers,
          rooms: snapshot.rooms,
          sessions: sessionsForFree,
          settings: snapshot.settings,
          holidays: snapshot.holidays,
          courseId: classChoice?.courseId,
          students: classChoice?.students,
        })
      : { freeTeachers: [], busyTeachers: [], freeRooms: [], roomsInUse: [] };

  const courseName = (teacherId: string) => {
    const teacher = snapshot.teachers.find((item) => item.id === teacherId);
    if (!teacher) return "";
    if (classChoice && teacher.courseIds.includes(classChoice.courseId)) return classChoice.courseName;
    return teacher.courseIds.map((id) => courseById.get(id)?.name).filter(Boolean).join(", ");
  };

  const freeTeachers = foundAgain.freeTeachers
    .map((teacher) => ({
      id: teacher.id,
      name: teacher.name,
      course: courseName(teacher.id),
      forCourse: Boolean(classChoice && snapshot.teachers.find((item) => item.id === teacher.id)?.courseIds.includes(classChoice.courseId)),
    }))
    .sort((a, b) => Number(b.forCourse) - Number(a.forCourse) || a.name.localeCompare(b.name));

  const smallRooms = snapshot.rooms
    .filter((room) => classChoice && room.seats < classChoice.students)
    .map((room) => `${room.name} has ${room.seats} seats.`);

  const teacherId = freeTeachers.some((teacher) => teacher.id === input.teacher) ? input.teacher! : "";
  const freeRoomId = foundAgain.freeRooms.some((room) => room.id === input.freeRoom) ? input.freeRoom! : "";
  const teacher = freeTeachers.find((item) => item.id === teacherId);
  const room = foundAgain.freeRooms.find((item) => item.id === freeRoomId);

  const skippedHolidays =
    scope === "every" && dates.length
      ? snapshot.holidays
          .filter((holiday) => {
            const weekday = isoWeekday(holiday.date);
            return (
              weekdays.includes(weekday) &&
              !closed.has(weekday) &&
              holiday.date >= dates[0] &&
              holiday.date <= dates[dates.length - 1]
            );
          })
          .map((holiday) => `${holiday.name} on ${dayLabel(holiday.date)}`)
      : [];

  const nearby =
    readyForLists && foundAgain.freeTeachers.length === 0 && slot && classChoice
      ? nearbyTimes({
          snapshot,
          classChoice,
          date,
          slotId,
          week,
          room: returnRoom,
          version,
          scope,
          days: weekdays.join(","),
          batchId: classChoice.batchId,
          sessionId: classChoice.sessionId,
          sessions: sessionsForFree,
        })
      : [];

  return {
    week,
    previousWeek: addDays(week, -7),
    nextWeek: addDays(week, 7),
    version,
    versionId,
    returnRoom,
    date,
    slotId,
    slotStart: slot ? clockTime(slot.startTime) : "",
    scope,
    weekdays,
    daysNeeded,
    classChoice,
    classes,
    dayButtons,
    slots,
    weekdayButtons: WEEKDAYS.filter((day) => !closed.has(day.n)).map((day) => ({ n: day.n, label: day.label })),
    freeTeachers,
    freeRooms: foundAgain.freeRooms,
    holidayNote: holidayNames.length ? `${dayLabel(date)} is ${holidayNames.join(" and ")}. Choose another date.` : "",
    teacherNote: busyTeacherNote(foundAgain.busyTeachers),
    roomNote: roomsInUseNote(foundAgain.roomsInUse, smallRooms),
    firstDate: scope === "every" && weekdays.length === daysNeeded && dates.length ? dates[0] : null,
    lastDate: scope === "every" && weekdays.length === daysNeeded && dates.length ? dates[dates.length - 1] : null,
    skippedHolidays,
    nearby,
    noTeacherFree: readyForLists && foundAgain.freeTeachers.length === 0,
    sentence:
      teacher && room && classChoice
        ? classSentence({
            course: classChoice.courseName,
            teacher: teacher.name,
            room: room.name,
            date,
            start: slot ? clockTime(slot.startTime) : "",
          })
        : null,
    saveTarget: version === "draft" ? "Saving to the draft." : "Saving to the published timetable.",
    teacherId,
    freeRoomId,
    sessionId: classChoice?.sessionId ?? null,
    movedDate: moved?.date ?? null,
    movedSlotId: moved?.slotId ?? null,
  };
}

function parseDays(value: string | undefined, scope: FindFreeScope) {
  if (scope !== "every") return [];
  const picked = (value ?? "")
    .split(",")
    .map((item) => Number(item))
    .filter((item) => item >= 1 && item <= 7);
  return [...new Set(picked)].sort((a, b) => a - b);
}

function nearbyTimes(input: {
  snapshot: Awaited<ReturnType<typeof readSchedulingSnapshot>>;
  classChoice: FindFreeClassChoice;
  date: string;
  slotId: string;
  week: string;
  room: string;
  version: TimetableVersionKind;
  scope: FindFreeScope;
  days: string;
  batchId: string;
  sessionId: string | null;
  sessions: Awaited<ReturnType<typeof readSchedulingSnapshot>>["sessions"];
}) {
  const closed = new Set(input.snapshot.settings.closedWeekdays);
  const holidays = new Set(input.snapshot.holidays.map((item) => item.date));
  const candidates: { date: string; slotId: string; start: string }[] = [];
  for (const slot of input.snapshot.slots) {
    if (slot.id !== input.slotId) candidates.push({ date: input.date, slotId: slot.id, start: clockTime(slot.startTime) });
  }
  for (let offset = 1; offset <= 7 && candidates.length < 12; offset += 1) {
    for (const date of [addDays(input.date, offset), addDays(input.date, -offset)]) {
      if (closed.has(isoWeekday(date)) || holidays.has(date)) continue;
      candidates.push({ date, slotId: input.slotId, start: clockTime(input.snapshot.slots.find((slot) => slot.id === input.slotId)?.startTime ?? "") });
    }
  }
  const found: NearbyTime[] = [];
  for (const candidate of candidates) {
    const slot = input.snapshot.slots.find((item) => item.id === candidate.slotId);
    if (!slot) continue;
    const result = findFree({
      dates: [candidate.date],
      slot,
      teachers: input.snapshot.teachers,
      rooms: input.snapshot.rooms,
      sessions: input.sessions,
      settings: input.snapshot.settings,
      holidays: input.snapshot.holidays,
      courseId: input.classChoice.courseId,
      students: input.classChoice.students,
    });
    if (!result.freeTeachers.length || !result.freeRooms.length) continue;
    found.push({
      date: candidate.date,
      slotId: candidate.slotId,
      label: `${weekdayName(isoWeekday(candidate.date))} ${dayLabel(candidate.date)} at ${candidate.start}`,
      href: findFreeHref({
        week: weekStart(candidate.date),
        room: input.room,
        version: input.version,
        date: candidate.date,
        slot: candidate.slotId,
        batch: input.batchId,
        session: input.sessionId ?? undefined,
        scope: input.scope,
        days: input.days,
      }),
    });
    if (found.length === 3) break;
  }
  return found;
}

async function listVersions(actor: Actor & { schoolId: string }) {
  return withActorSchool(actor, async (client) => {
    const result = await client.query<{ id: string; status: string }>(
      `select id, status from timetable_versions where school_id = $1 and status in ('published', 'draft')`,
      [actor.schoolId],
    );
    return result.rows;
  });
}

async function listCourses(actor: Actor & { schoolId: string }) {
  return withActorSchool(actor, async (client) => {
    const result = await client.query<{ id: string; name: string; sessions_per_week: number }>(
      `select id, name, sessions_per_week from courses where school_id = $1 and active = true`,
      [actor.schoolId],
    );
    return result.rows.map((row) => ({ id: row.id, name: row.name, sessionsPerWeek: row.sessions_per_week }));
  });
}

async function readSession(actor: Actor & { schoolId: string }, versionId: string, sessionId: string) {
  return withActorSchool(actor, async (client) => {
    const result = await client.query<{ id: string; batch_id: string; date: string; slot_id: string | null }>(
      `select id, batch_id, date::text, slot_id from sessions where id = $1 and school_id = $2 and version_id = $3 and status = 'planned'`,
      [sessionId, actor.schoolId, versionId],
    );
    return result.rows[0]
      ? {
          id: result.rows[0].id,
          batchId: result.rows[0].batch_id,
          date: result.rows[0].date,
          slotId: result.rows[0].slot_id,
        }
      : null;
  });
}

async function listClassChoices(
  actor: Actor & { schoolId: string },
  versionId: string,
  snapshot: Awaited<ReturnType<typeof readSchedulingSnapshot>>,
  courseById: Map<string, { id: string; name: string; sessionsPerWeek: number }>,
  moved: { id: string; batchId: string; date: string; slotId: string | null } | null,
) {
  const choices: FindFreeClassChoice[] = [];
  if (moved) {
    const batch = snapshot.batches.find((item) => item.id === moved.batchId);
    const course = batch ? courseById.get(batch.courseId) : undefined;
    if (batch && course) {
      choices.push({
        id: moved.id,
        label: `${batch.code} on ${dayLabel(moved.date)}`,
        batchId: batch.id,
        sessionId: moved.id,
        courseId: batch.courseId,
        courseName: course.name,
        sessionsPerWeek: course.sessionsPerWeek,
        students: batch.expectedStudents,
        startDate: batch.startDate,
        totalSessions: batch.totalSessions,
      });
    }
  }
  for (const batch of snapshot.batches) {
    if (moved && batch.id === moved.batchId) continue;
    const course = courseById.get(batch.courseId);
    if (!course) continue;
    choices.push({
      id: batch.id,
      label: `${batch.code} · ${course.name}`,
      batchId: batch.id,
      sessionId: null,
      courseId: batch.courseId,
      courseName: course.name,
      sessionsPerWeek: course.sessionsPerWeek,
      students: batch.expectedStudents,
      startDate: batch.startDate,
      totalSessions: batch.totalSessions,
    });
  }
  return choices;
}

function emptyPage(input: {
  week: string;
  version: TimetableVersionKind;
  versionId: string | null;
  returnRoom: string;
  scope: FindFreeScope;
}): FindFreePageData {
  return {
    week: input.week,
    previousWeek: addDays(input.week, -7),
    nextWeek: addDays(input.week, 7),
    version: input.version,
    versionId: input.versionId,
    returnRoom: input.returnRoom,
    date: "",
    slotId: "",
    slotStart: "",
    scope: input.scope,
    weekdays: [],
    daysNeeded: 1,
    classChoice: null,
    classes: [],
    dayButtons: [],
    slots: [],
    weekdayButtons: [],
    freeTeachers: [],
    freeRooms: [],
    holidayNote: "",
    teacherNote: "",
    roomNote: "",
    firstDate: null,
    lastDate: null,
    skippedHolidays: [],
    nearby: [],
    noTeacherFree: false,
    sentence: null,
    saveTarget: "Saving to the draft.",
    teacherId: "",
    freeRoomId: "",
    sessionId: null,
    movedDate: null,
    movedSlotId: null,
  };
}

export function pageLink(page: FindFreePageData, extra: Record<string, string | undefined> = {}) {
  const clearPeople = extra.date !== undefined || extra.slot !== undefined;
  return findFreeHref({
    week: extra.week ?? page.week,
    room: page.returnRoom,
    version: page.version,
    date: extra.date === "" ? undefined : (extra.date ?? page.date),
    slot: extra.slot ?? page.slotId,
    batch: extra.batch ?? page.classChoice?.batchId,
    session: extra.session ?? page.sessionId ?? undefined,
    scope: extra.scope ?? page.scope,
    days: extra.days ?? (page.weekdays.length ? page.weekdays.join(",") : undefined),
    teacher: clearPeople ? undefined : (extra.teacher ?? (page.teacherId || undefined)),
    freeRoom: clearPeople ? undefined : (extra.freeRoom ?? (page.freeRoomId || undefined)),
  });
}
