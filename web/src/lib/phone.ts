import { dayLabel } from "./timetable";
import { isoWeekday, weekdayName } from "./weekdays";

export function helloLine(name: string) {
  return `Hello, ${name}`;
}

export function phoneDate(date: string) {
  return `${weekdayName(isoWeekday(date))} ${dayLabel(date)}`;
}

export function classWhen(date: string, start: string) {
  return `${phoneDate(date)} at ${start}`;
}
