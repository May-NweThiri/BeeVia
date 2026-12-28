import { addDays, MONTHS } from "./holiday-dates";
import { isoWeekday } from "./weekdays";
import { weekStart } from "@/scheduling/dates";

export type TimetableVersionKind = "published" | "draft";

export type TimetableQuery = {
  week: string;
  room: string;
  version: TimetableVersionKind;
  day?: string;
  session?: string;
  publish?: boolean;
  cancel?: boolean;
};

export function parseVersion(value: string | undefined): TimetableVersionKind {
  return value === "draft" ? "draft" : "published";
}

export function shownTimetableVersion(
  value: string | undefined,
  draftId: string | null,
): TimetableVersionKind {
  if (value === "published") return "published";
  if (value === "draft") return draftId ? "draft" : "published";
  return draftId ? "draft" : "published";
}

export function parseWeek(value: string | undefined, today: string) {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) return weekStart(value);
  return weekStart(today);
}

export function weekDates(monday: string) {
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

export function weekLabel(monday: string) {
  const sunday = addDays(monday, 6);
  const startDay = Number(monday.slice(8, 10));
  const endDay = Number(sunday.slice(8, 10));
  const startMonth = MONTHS[Number(monday.slice(5, 7)) - 1];
  const endMonth = MONTHS[Number(sunday.slice(5, 7)) - 1];
  if (monday.slice(0, 7) === sunday.slice(0, 7)) return `${startDay} to ${endDay} ${startMonth}`;
  if (monday.slice(0, 4) === sunday.slice(0, 4)) {
    return `${startDay} ${startMonth} to ${endDay} ${endMonth}`;
  }
  return `${startDay} ${startMonth} ${monday.slice(0, 4)} to ${endDay} ${endMonth} ${sunday.slice(0, 4)}`;
}

export function dayLabel(date: string) {
  return `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
}

export function roomsAsButtons(count: number) {
  return count <= 8;
}

export function timetableHref(query: TimetableQuery) {
  const params = new URLSearchParams();
  params.set("week", query.week);
  params.set("room", query.room);
  params.set("version", query.version);
  if (query.day) params.set("day", query.day);
  if (query.session) params.set("session", query.session);
  if (query.publish) params.set("publish", "1");
  if (query.cancel) params.set("cancel", "1");
  return `/timetable?${params.toString()}`;
}

export function findFreeHref(input: {
  week: string;
  room: string;
  version: TimetableVersionKind;
  date?: string;
  slot?: string;
  session?: string;
  batch?: string;
}) {
  const params = new URLSearchParams();
  if (input.date) params.set("date", input.date);
  if (input.slot) params.set("slot", input.slot);
  if (input.session) params.set("session", input.session);
  if (input.batch) params.set("batch", input.batch);
  params.set("week", input.week);
  params.set("room", input.room);
  params.set("version", input.version);
  return `/find-free?${params.toString()}`;
}

export function chosenDay(week: string, day: string | undefined, today: string) {
  const dates = weekDates(week);
  if (day && dates.includes(day)) return day;
  if (dates.includes(today)) return today;
  return dates[0];
}

export function weekdayOf(date: string) {
  return isoWeekday(date);
}
