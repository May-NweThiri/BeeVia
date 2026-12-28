import { addDays, MONTHS } from "./holiday-dates";
import { isoWeekday, weekdayName } from "./weekdays";
import { dayLabel, findFreeHref } from "./timetable";
import { weekStart } from "@/scheduling/dates";

export type TodayClass = {
  id: string;
  batchId: string;
  course: string;
  background: string;
  text: string;
  room: string | null;
  teacher: string | null;
  slotId: string | null;
  date: string;
  start: string | null;
};

export type MissingClass = TodayClass & { slotId: string; start: string };

export type UnplacedBatch = {
  id: string;
  code: string;
  course: string;
  startDate: string;
};

export type AttentionCard =
  | {
      kind: "missing" | "batch";
      sentence: string;
      href: string;
      button: string;
      more: string | null;
      moreHref: string | null;
    }
  | { kind: "holidays"; sentence: string; href: string; button: string; more: string | null; moreHref: string | null }
  | { kind: "clear"; sentence: string };

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || name;
}

export function greetingFor(hour: number, name: string) {
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return `${hello}, ${firstName(name)}`;
}

export function classCountLine(count: number) {
  return count === 1 ? "1 class today." : `${count} classes today.`;
}

export function dateLine(date: string, count: number) {
  return `${weekdayName(isoWeekday(date))} ${dayLabel(date)}. ${classCountLine(count)}`;
}

export function classDetail(room: string | null, teacher: string | null) {
  if (room && teacher) return `${room}, ${teacher}`;
  if (room) return `${room}, no teacher yet`;
  if (teacher) return `${teacher}, no room yet`;
  return "No teacher or room yet";
}

export function missingSentence(item: MissingClass) {
  const missing =
    !item.teacher && !item.room
      ? "It has no teacher or room yet."
      : !item.teacher
        ? "It has no teacher yet."
        : "It has no room yet.";
  return `One class needs a place. ${item.course}, ${weekdayName(isoWeekday(item.date))} at ${item.start}. ${missing}`;
}

export function holidaySentence(name: string, start: string, end: string) {
  const range = holidayRange(start, end);
  if (start === end) return `Next holiday. ${name}, ${range}. No classes on this day.`;
  return `Next long holiday. ${name}, ${range}. No classes on these days.`;
}

export function holidayRange(start: string, end: string) {
  if (start === end) return dayLabel(start);
  const startDay = Number(start.slice(8, 10));
  const endDay = Number(end.slice(8, 10));
  const startMonth = MONTHS[Number(start.slice(5, 7)) - 1];
  const endMonth = MONTHS[Number(end.slice(5, 7)) - 1];
  if (start.slice(0, 7) === end.slice(0, 7)) return `${startDay} to ${endDay} ${startMonth}`;
  return `${startDay} ${startMonth} to ${endDay} ${endMonth}`;
}

export function nextTeachingDay(from: string, closedWeekdays: number[], holidays: Set<string>) {
  let date = addDays(from, 1);
  for (let step = 0; step < 60; step += 1) {
    if (!closedWeekdays.includes(isoWeekday(date)) && !holidays.has(date)) return date;
    date = addDays(date, 1);
  }
  return date;
}

export function closedNote(input: {
  today: string;
  closed: boolean;
  holidayName: string | null;
  nextDay: string;
}) {
  if (input.holidayName) {
    return `Today is ${input.holidayName}. Next teaching day is ${weekdayName(isoWeekday(input.nextDay))} ${dayLabel(input.nextDay)}.`;
  }
  if (input.closed) {
    return `The school is closed today. Next teaching day is ${weekdayName(isoWeekday(input.nextDay))} ${dayLabel(input.nextDay)}.`;
  }
  return null;
}

export function moreLine(extra: number) {
  if (extra <= 0) return null;
  return extra === 1 ? "and 1 more" : `and ${extra} more`;
}

export function findFreeForClass(item: MissingClass, roomId: string) {
  return findFreeHref({
    week: weekStart(item.date),
    room: roomId,
    version: "published",
    date: item.date,
    slot: item.slotId,
    session: item.id,
    batch: item.batchId,
  });
}

export function findFreeForBatch(batch: UnplacedBatch, today: string) {
  return findFreeHref({
    week: weekStart(batch.startDate < today ? today : batch.startDate),
    room: "",
    version: "published",
    date: batch.startDate < today ? today : batch.startDate,
    batch: batch.id,
  });
}

export function pickAttention(input: {
  missing: MissingClass[];
  unconfirmedYears: number[];
  batches: UnplacedBatch[];
  today: string;
  roomId: string;
}): AttentionCard {
  if (input.missing.length) {
    const first = input.missing[0];
    const extra = input.missing.length - 1;
    return {
      kind: "missing",
      sentence: missingSentence(first),
      href: findFreeForClass(first, input.roomId),
      button: "Find who is free",
      more: moreLine(extra),
      moreHref: extra
        ? findFreeHref({ week: weekStart(first.date), room: input.roomId, version: "published", date: first.date })
        : null,
    };
  }
  if (input.unconfirmedYears.length) {
    const year = input.unconfirmedYears[0];
    const extra = input.unconfirmedYears.length - 1;
    return {
      kind: "holidays",
      sentence: `The ${year} holidays are not confirmed.`,
      href: `/holidays?year=${year}&month=1`,
      button: "Open Holidays",
      more: moreLine(extra),
      moreHref: extra ? `/holidays?year=${input.unconfirmedYears[1]}&month=1` : null,
    };
  }
  if (input.batches.length) {
    const first = input.batches[0];
    const extra = input.batches.length - 1;
    return {
      kind: "batch",
      sentence: `${first.course} starts on ${dayLabel(first.startDate)} and has no place yet.`,
      href: findFreeForBatch(first, input.today),
      button: "Find who is free",
      more: moreLine(extra),
      moreHref: extra
        ? findFreeHref({ week: weekStart(input.today), room: input.roomId, version: "published" })
        : null,
    };
  }
  return { kind: "clear", sentence: "Everything has a place." };
}

export function groupHolidays(rows: { date: string; name: string }[]) {
  const groups: { name: string; start: string; end: string }[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.name === row.name && addDays(last.end, 1) === row.date) {
      last.end = row.date;
    } else {
      groups.push({ name: row.name, start: row.date, end: row.date });
    }
  }
  return groups;
}
