import { isoWeekday } from "@/lib/weekdays";
import { slotHours, weekStart } from "./dates";
import type {
  HolidayInfo,
  PlacementProblem,
  RoomInfo,
  SchoolSchedulingSettings,
  SessionInfo,
  SlotInfo,
  TeacherInfo,
} from "./types";

export type CheckPlacementInput = {
  teacher: TeacherInfo;
  room: RoomInfo;
  courseId: string;
  dates: string[];
  slot: SlotInfo;
  students: number;
  settings: SchoolSchedulingSettings;
  holidays: HolidayInfo[];
  sessions: SessionInfo[];
  ignoreBatchId?: string;
};

export function checkPlacement(input: CheckPlacementInput): PlacementProblem[] {
  const problems: PlacementProblem[] = [];
  const holidays = new Map(input.holidays.map((item) => [item.date, item.name]));
  const others = input.sessions.filter((session) => session.batchId !== input.ignoreBatchId);
  const hours = slotHours(input.slot.startTime, input.slot.endTime);

  if (!input.teacher.courseIds.includes(input.courseId)) {
    problems.push({
      code: "teacher_cannot_teach_course",
      date: null,
      teacherName: input.teacher.name,
    });
  }
  if (input.slot.isEvening && !input.teacher.canTeachEvenings) {
    problems.push({
      code: "teacher_no_evening",
      date: null,
      teacherName: input.teacher.name,
    });
  }
  if (input.students > input.room.seats) {
    problems.push({
      code: "too_many_students",
      date: null,
      roomName: input.room.name,
      students: input.students,
      seats: input.room.seats,
    });
  }

  for (const date of input.dates) {
    const weekday = isoWeekday(date);
    const holidayName = holidays.get(date);
    if (holidayName || input.settings.closedWeekdays.includes(weekday)) {
      problems.push({
        code: "holiday_or_closed",
        date,
        holidayName,
        closed: input.settings.closedWeekdays.includes(weekday),
      });
    }
    if (!input.teacher.availableWeekdays.includes(weekday)) {
      problems.push({
        code: "teacher_unavailable",
        date,
        teacherName: input.teacher.name,
        weekday,
      });
    }
    const teacherBusy = others.find(
      (session) =>
        session.date === date && session.slotId === input.slot.id && session.teacherId === input.teacher.id,
    );
    if (teacherBusy) {
      problems.push({
        code: "teacher_busy",
        date,
        teacherName: input.teacher.name,
        roomName: teacherBusy.roomName ?? "another room",
      });
    }
    const roomBusy = others.find(
      (session) => session.date === date && session.slotId === input.slot.id && session.roomId === input.room.id,
    );
    if (roomBusy) {
      problems.push({
        code: "room_busy",
        date,
        roomName: input.room.name,
        batchCode: roomBusy.batchCode,
      });
    }
  }

  const weeks = new Set(input.dates.map(weekStart));
  for (const start of weeks) {
    const weekDates = input.dates.filter((date) => weekStart(date) === start);
    const existing = others.filter(
      (session) => session.teacherId === input.teacher.id && weekStart(session.date) === start,
    );
    const teachingDays = new Set([...existing.map((session) => session.date), ...weekDates]);
    if (teachingDays.size > input.settings.maxTeachingDaysPerWeek) {
      problems.push({
        code: "too_many_teaching_days",
        date: weekDates[0] ?? start,
        teacherName: input.teacher.name,
        hours: teachingDays.size,
        limit: input.settings.maxTeachingDaysPerWeek,
      });
    }
    const placedHours = existing.reduce((sum, session) => sum + session.hours, 0);
    const nextHours = roundHours(placedHours + hours * weekDates.length);
    if (nextHours > input.teacher.weeklyHourLimit) {
      problems.push({
        code: "over_hour_limit",
        date: weekDates[0] ?? start,
        teacherName: input.teacher.name,
        hours: nextHours,
        limit: input.teacher.weeklyHourLimit,
      });
    }
  }

  return problems;
}

function roundHours(value: number) {
  return Math.round(value * 100) / 100;
}
