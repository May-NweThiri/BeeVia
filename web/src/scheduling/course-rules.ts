import { isoWeekday } from "@/lib/weekdays";

export type CourseRule = {
  id: string;
  allowedWeekdays: number[];
  allowedSlotIds: string[];
  exceptions: { endDate: string; weekdays: number[]; slotIds: string[] }[];
};

export function courseAllows(
  course: CourseRule,
  slotId: string,
  weekday: number,
  finishDate: string,
) {
  const weekdayOk =
    course.allowedWeekdays.length === 0 || course.allowedWeekdays.includes(weekday);
  const slotOk = course.allowedSlotIds.length === 0 || course.allowedSlotIds.includes(slotId);
  if (weekdayOk && slotOk) return true;
  return course.exceptions.some((exception) => {
    if (finishDate > exception.endDate) return false;
    const weekdayGranted =
      weekdayOk || exception.weekdays.length === 0 || exception.weekdays.includes(weekday);
    const slotGranted = slotOk || exception.slotIds.length === 0 || exception.slotIds.includes(slotId);
    if (!weekdayGranted || !slotGranted) return false;
    if (!weekdayOk && exception.slotIds.length > 0 && !exception.slotIds.includes(slotId)) return false;
    if (!slotOk && exception.weekdays.length > 0 && !exception.weekdays.includes(weekday)) return false;
    return true;
  });
}

export function courseRuleProblems(
  course: CourseRule,
  slotId: string,
  dates: string[],
): string[] {
  if (!dates.length) return [];
  const finishDate = dates[dates.length - 1];
  const problems: string[] = [];
  for (const date of dates) {
    if (!courseAllows(course, slotId, isoWeekday(date), finishDate)) {
      problems.push(date);
    }
  }
  return problems;
}
