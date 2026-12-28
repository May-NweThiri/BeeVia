import { checkPlacement } from "./check";
import type {
  HolidayInfo,
  PlacementProblem,
  RoomInfo,
  SchoolSchedulingSettings,
  SessionInfo,
  SlotInfo,
  TeacherInfo,
} from "./types";

export type FindFreeInput = {
  dates: string[];
  slot: SlotInfo;
  teachers: TeacherInfo[];
  rooms: RoomInfo[];
  sessions: SessionInfo[];
  settings: SchoolSchedulingSettings;
  holidays: HolidayInfo[];
  courseId?: string;
  students?: number;
};

export type BusyTeacher = {
  id: string;
  name: string;
  problems: PlacementProblem[];
};

export type RoomInUse = {
  id: string;
  name: string;
  date: string;
  batchCode: string;
};

export function findFree(input: FindFreeInput) {
  const dates = [...new Set(input.dates)].sort();
  const freeTeachers: { id: string; name: string }[] = [];
  const busyTeachers: BusyTeacher[] = [];
  const dummyRoom = input.rooms[0] ?? { id: "none", name: "Room", seats: 999 };

  for (const teacher of input.teachers) {
    const problems = checkPlacement({
      teacher,
      room: dummyRoom,
      courseId: input.courseId ?? teacher.courseIds[0] ?? "",
      dates,
      slot: input.slot,
      students: input.students ?? 0,
      settings: input.settings,
      holidays: input.holidays,
      sessions: input.sessions,
    }).filter((problem) => problem.code !== "too_many_students" && problem.code !== "room_busy");
    if (problems.length === 0) freeTeachers.push({ id: teacher.id, name: teacher.name });
    else busyTeachers.push({ id: teacher.id, name: teacher.name, problems });
  }

  const freeRooms: RoomInfo[] = [];
  const roomsInUse: RoomInUse[] = [];
  for (const room of input.rooms) {
    const uses = dates.flatMap((date) => {
      const session = input.sessions.find(
        (item) => item.date === date && item.slotId === input.slot.id && item.roomId === room.id,
      );
      return session ? [{ id: room.id, name: room.name, date, batchCode: session.batchCode }] : [];
    });
    if (uses.length === 0 && (input.students === undefined || room.seats >= input.students)) {
      freeRooms.push(room);
    }
    roomsInUse.push(...uses);
  }

  return { freeTeachers, busyTeachers, freeRooms, roomsInUse };
}
