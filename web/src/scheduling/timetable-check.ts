import { checkPlacement } from "./check";
import { courseRuleProblems, type CourseRule } from "./course-rules";
import { makeSessionDates, slotHours } from "./dates";
import type {
  HolidayInfo,
  RoomInfo,
  SchoolSchedulingSettings,
  SessionInfo,
  SlotInfo,
  TeacherInfo,
} from "./types";

export type CheckBatch = {
  id: string;
  code: string;
  courseId: string;
  startDate: string;
  totalSessions: number;
  expectedStudents: number;
};

export type CheckPlacementRow = {
  batchId: string;
  teacherId: string | null;
  roomId: string | null;
  slotId: string | null;
  weekdays: number[];
  locked: boolean;
};

export type CheckCourse = CourseRule & {
  sessionsPerWeek: number;
};

export type TimetableCheckInput = {
  settings: SchoolSchedulingSettings;
  holidays: HolidayInfo[];
  teachers: TeacherInfo[];
  rooms: RoomInfo[];
  slots: SlotInfo[];
  courses: CheckCourse[];
  batches: CheckBatch[];
  placements: CheckPlacementRow[];
  lockedFromStart?: CheckPlacementRow[];
};

export type TimetableCheckProblem = {
  batchCode: string;
  message: string;
};

export function checkTimetable(input: TimetableCheckInput): TimetableCheckProblem[] {
  const problems: TimetableCheckProblem[] = [];
  const sessions: SessionInfo[] = [];
  const teachers = new Map(input.teachers.map((item) => [item.id, item]));
  const rooms = new Map(input.rooms.map((item) => [item.id, item]));
  const slots = new Map(input.slots.map((item) => [item.id, item]));
  const courses = new Map(input.courses.map((item) => [item.id, item]));
  const batches = new Map(input.batches.map((item) => [item.id, item]));

  for (const placement of input.placements) {
    const batch = batches.get(placement.batchId);
    if (!batch) {
      problems.push({ batchCode: placement.batchId, message: "This batch is not in the school." });
      continue;
    }
    if (!placement.teacherId || !placement.roomId || !placement.slotId) continue;
    const teacher = teachers.get(placement.teacherId);
    const room = rooms.get(placement.roomId);
    const slot = slots.get(placement.slotId);
    const course = courses.get(batch.courseId);
    if (!teacher || !room || !slot || !course) {
      problems.push({ batchCode: batch.code, message: "This class uses a teacher, room or time that is not in the school." });
      continue;
    }
    if (placement.weekdays.length !== course.sessionsPerWeek) {
      problems.push({ batchCode: batch.code, message: "This batch does not keep the course days." });
    }
    const dates = makeSessionDates({
      startDate: batch.startDate,
      weekdays: placement.weekdays,
      totalSessions: batch.totalSessions,
      closedWeekdays: input.settings.closedWeekdays,
      holidays: input.holidays.map((item) => item.date),
    });
    if (dates.length !== batch.totalSessions) {
      problems.push({ batchCode: batch.code, message: "This batch does not have all of its class dates." });
    }
    if (courseRuleProblems(course, slot.id, dates).length) {
      problems.push({ batchCode: batch.code, message: "This batch uses a day or time the course does not allow." });
    }
    const hours = slotHours(slot.startTime, slot.endTime);
    for (const date of dates) {
      sessions.push({
        date,
        slotId: slot.id,
        teacherId: teacher.id,
        teacherName: teacher.name,
        roomId: room.id,
        roomName: room.name,
        batchId: batch.id,
        batchCode: batch.code,
        hours,
      });
    }
  }

  for (const placement of input.placements) {
    const batch = batches.get(placement.batchId);
    if (!batch || !placement.teacherId || !placement.roomId || !placement.slotId) continue;
    const teacher = teachers.get(placement.teacherId);
    const room = rooms.get(placement.roomId);
    const slot = slots.get(placement.slotId);
    if (!teacher || !room || !slot) continue;
    const dates = sessions.filter((session) => session.batchId === batch.id).map((session) => session.date);
    const found = checkPlacement({
      teacher,
      room,
      courseId: batch.courseId,
      dates,
      slot,
      students: batch.expectedStudents,
      settings: input.settings,
      holidays: input.holidays,
      sessions,
      ignoreBatchId: batch.id,
    });
    for (const problem of found) {
      problems.push({ batchCode: batch.code, message: problem.code });
    }
  }

  if (input.lockedFromStart) {
    for (const locked of input.lockedFromStart.filter((item) => item.locked && item.teacherId)) {
      const now = input.placements.find((item) => item.batchId === locked.batchId);
      const batch = batches.get(locked.batchId);
      if (
        !now ||
        now.teacherId !== locked.teacherId ||
        now.roomId !== locked.roomId ||
        now.slotId !== locked.slotId ||
        now.weekdays.join() !== locked.weekdays.join()
      ) {
        problems.push({
          batchCode: batch?.code ?? locked.batchId,
          message: "A locked class moved.",
        });
      }
    }
  }

  return problems;
}

export function sessionsFromPlacements(input: TimetableCheckInput) {
  const sessions: { batchId: string; date: string; slotId: string; teacherId: string; roomId: string }[] = [];
  for (const placement of input.placements) {
    const batch = input.batches.find((item) => item.id === placement.batchId);
    if (!batch || !placement.teacherId || !placement.roomId || !placement.slotId) continue;
    const dates = makeSessionDates({
      startDate: batch.startDate,
      weekdays: placement.weekdays,
      totalSessions: batch.totalSessions,
      closedWeekdays: input.settings.closedWeekdays,
      holidays: input.holidays.map((item) => item.date),
    });
    for (const date of dates) {
      sessions.push({
        batchId: batch.id,
        date,
        slotId: placement.slotId,
        teacherId: placement.teacherId,
        roomId: placement.roomId,
      });
    }
  }
  return sessions;
}
