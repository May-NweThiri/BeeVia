import { weekdayName } from "@/lib/weekdays";
import type { PlacementProblem } from "./types";

export function problemSentence(problem: PlacementProblem) {
  if (problem.code === "teacher_busy") {
    return `${problem.teacherName} is teaching in ${problem.roomName}.`;
  }
  if (problem.code === "room_busy") {
    return `${problem.roomName} is used by ${problem.batchCode}.`;
  }
  if (problem.code === "teacher_unavailable") {
    return `${problem.teacherName} does not work on ${weekdayName(problem.weekday ?? 0)}.`;
  }
  if (problem.code === "teacher_no_evening") {
    return `${problem.teacherName} does not teach evenings.`;
  }
  if (problem.code === "teacher_cannot_teach_course") {
    return `${problem.teacherName} cannot teach this course.`;
  }
  if (problem.code === "too_many_teaching_days") {
    return `${problem.teacherName} would teach more than ${problem.limit} days that week.`;
  }
  if (problem.code === "over_hour_limit") {
    return `${problem.teacherName} would go over the weekly hour limit.`;
  }
  if (problem.code === "holiday_or_closed") {
    if (problem.holidayName) return `${problem.date} is ${problem.holidayName}.`;
    return `${problem.date} is a closed day.`;
  }
  return `${problem.roomName} has ${problem.seats} seats.`;
}
