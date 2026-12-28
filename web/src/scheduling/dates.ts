import { addDays } from "@/lib/holiday-dates";
import { isoWeekday } from "@/lib/weekdays";

export type SessionDateInput = {
  startDate: string;
  weekdays: number[];
  totalSessions: number;
  closedWeekdays: number[];
  holidays: Iterable<string>;
};

export function slotHours(startTime: string, endTime: string) {
  return (minutesOf(endTime) - minutesOf(startTime)) / 60;
}

export function weekStart(date: string) {
  return addDays(date, 1 - isoWeekday(date));
}

export function makeSessionDates(input: SessionDateInput) {
  const holidays = input.holidays instanceof Set ? input.holidays : new Set(input.holidays);
  const dates: string[] = [];
  let cursor = input.startDate;
  let guard = 0;
  while (dates.length < input.totalSessions && guard < 800) {
    const weekday = isoWeekday(cursor);
    const open =
      input.weekdays.includes(weekday) &&
      !input.closedWeekdays.includes(weekday) &&
      !holidays.has(cursor);
    if (open) dates.push(cursor);
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return dates;
}

export function sessionsBetween(input: {
  startDate: string;
  endDate: string;
  weekdays: number[];
  closedWeekdays: number[];
  holidays: Iterable<string>;
}) {
  const holidays = input.holidays instanceof Set ? input.holidays : new Set(input.holidays);
  const dates: string[] = [];
  let cursor = input.startDate;
  let guard = 0;
  while (cursor <= input.endDate && guard < 800) {
    const weekday = isoWeekday(cursor);
    const open =
      input.weekdays.includes(weekday) &&
      !input.closedWeekdays.includes(weekday) &&
      !holidays.has(cursor);
    if (open) dates.push(cursor);
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return dates;
}

function minutesOf(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}
