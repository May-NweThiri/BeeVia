export type SchoolSchedulingSettings = {
  closedWeekdays: number[];
  maxTeachingDaysPerWeek: number;
};

export type SlotInfo = {
  id: string;
  startTime: string;
  endTime: string;
  isEvening: boolean;
};

export type TeacherInfo = {
  id: string;
  name: string;
  weeklyHourLimit: number;
  canTeachEvenings: boolean;
  availableWeekdays: number[];
  courseIds: string[];
};

export type RoomInfo = {
  id: string;
  name: string;
  seats: number;
};

export type HolidayInfo = {
  date: string;
  name: string;
};

export type SessionInfo = {
  date: string;
  slotId: string | null;
  teacherId: string | null;
  teacherName: string | null;
  roomId: string | null;
  roomName: string | null;
  batchId: string;
  batchCode: string;
  hours: number;
};

export type ProblemCode =
  | "teacher_busy"
  | "room_busy"
  | "teacher_unavailable"
  | "teacher_no_evening"
  | "teacher_cannot_teach_course"
  | "too_many_teaching_days"
  | "over_hour_limit"
  | "holiday_or_closed"
  | "too_many_students";

export type PlacementProblem = {
  code: ProblemCode;
  date: string | null;
  teacherName?: string;
  roomName?: string;
  batchCode?: string;
  weekday?: number;
  hours?: number;
  limit?: number;
  students?: number;
  seats?: number;
  holidayName?: string;
  closed?: boolean;
};
