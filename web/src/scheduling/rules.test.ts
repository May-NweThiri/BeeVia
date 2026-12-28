import { describe, expect, test } from "vitest";
import { checkPlacement, type CheckPlacementInput } from "./check";
import { makeSessionDates, slotHours, weekStart } from "./dates";
import { findFree } from "./find-free";
import type { SessionInfo } from "./types";

const nvSettings = { closedWeekdays: [3], maxTeachingDaysPerWeek: 4 };
const hillSettings = { closedWeekdays: [6, 7], maxTeachingDaysPerWeek: 3 };
const thingyan = Array.from({ length: 9 }, (_, index) => `2027-04-${String(10 + index).padStart(2, "0")}`);

const nvSlot = { id: "slot-nv", startTime: "09:00:00", endTime: "10:30:00", isEvening: false };
const nvEvening = { id: "slot-eve", startTime: "17:00:00", endTime: "18:30:00", isEvening: true };
const hillSlot = { id: "slot-hill", startTime: "09:00:00", endTime: "10:00:00", isEvening: false };

const hnin = {
  id: "hnin",
  name: "Daw Hnin",
  weeklyHourLimit: 25,
  canTeachEvenings: true,
  availableWeekdays: [1, 2, 4, 5],
  courseIds: ["architecture"],
};
const lin = {
  id: "lin",
  name: "Ko Lin",
  weeklyHourLimit: 25,
  canTeachEvenings: false,
  availableWeekdays: [1, 2, 4, 5],
  courseIds: ["model"],
};
const hillTeacher = {
  id: "hill-aung",
  name: "U Aung",
  weeklyHourLimit: 16,
  canTeachEvenings: false,
  availableWeekdays: [1, 2, 4, 5],
  courseIds: ["hill-drawing"],
};

const room1 = { id: "room-1", name: "Room 1", seats: 12 };
const room5 = { id: "room-5", name: "Room 5", seats: 6 };
const hillRoom = { id: "hill-room", name: "Hill Room 1", seats: 10 };

function session(partial: Partial<SessionInfo> & Pick<SessionInfo, "date" | "batchId" | "batchCode">): SessionInfo {
  return {
    slotId: nvSlot.id,
    teacherId: hnin.id,
    teacherName: hnin.name,
    roomId: room1.id,
    roomName: room1.name,
    hours: 1.5,
    ...partial,
  };
}

function base(overrides: Partial<CheckPlacementInput> = {}): CheckPlacementInput {
  return {
    teacher: hnin,
    room: room1,
    courseId: "architecture",
    dates: ["2027-01-04"],
    slot: nvSlot,
    students: 10,
    settings: nvSettings,
    holidays: [],
    sessions: [],
    ...overrides,
  };
}

function codes(input: CheckPlacementInput) {
  return checkPlacement(input).map((problem) => problem.code);
}

describe("makeSessionDates", () => {
  test("skips closed days and confirmed holidays and keeps the full number of sessions", () => {
    const dates = makeSessionDates({
      startDate: "2027-04-05",
      weekdays: [1, 4],
      totalSessions: 4,
      closedWeekdays: [3],
      holidays: thingyan,
    });
    expect(dates).toEqual(["2027-04-05", "2027-04-08", "2027-04-19", "2027-04-22"]);
    expect(dates).toHaveLength(4);
    expect(dates.at(-1)! > "2027-04-15").toBe(true);
  });

  test("Hill School skips the weekend and keeps the full number of sessions", () => {
    const dates = makeSessionDates({
      startDate: "2027-01-01",
      weekdays: [1, 5],
      totalSessions: 4,
      closedWeekdays: [6, 7],
      holidays: ["2027-01-01"],
    });
    expect(dates).toEqual(["2027-01-04", "2027-01-08", "2027-01-11", "2027-01-15"]);
  });
});

describe("weeks", () => {
  test("a week that crosses a month still starts on Monday", () => {
    expect(weekStart("2027-02-01")).toBe("2027-02-01");
    expect(weekStart("2027-01-31")).toBe("2027-01-25");
    expect(slotHours("09:00:00", "10:30:00")).toBe(1.5);
  });

  test("a week that crosses a year still starts on Monday", () => {
    expect(weekStart("2027-01-01")).toBe("2026-12-28");
    expect(weekStart("2026-12-31")).toBe("2026-12-28");
  });
});

describe("checkPlacement", () => {
  test("allows a free teacher, room, day and slot", () => {
    expect(checkPlacement(base())).toEqual([]);
  });

  test("refuses when the teacher is already teaching, and names the room", () => {
    const problems = checkPlacement(
      base({
        sessions: [session({ date: "2027-01-04", batchId: "other", batchCode: "AD-A", roomName: "Room 2" })],
      }),
    );
    expect(problems).toContainEqual(
      expect.objectContaining({ code: "teacher_busy", date: "2027-01-04", roomName: "Room 2" }),
    );
  });

  test("allows a teacher who is free in that slot", () => {
    expect(
      codes(
        base({
          sessions: [session({ date: "2027-01-04", batchId: "other", batchCode: "AD-A", slotId: "other-slot" })],
        }),
      ),
    ).not.toContain("teacher_busy");
  });

  test("refuses when the room is in use, and names the batch", () => {
    const problems = checkPlacement(
      base({
        sessions: [
          session({
            date: "2027-01-04",
            batchId: "other",
            batchCode: "P-A",
            teacherId: "thet",
            teacherName: "Ko Thet",
          }),
        ],
      }),
    );
    expect(problems).toContainEqual(
      expect.objectContaining({ code: "room_busy", date: "2027-01-04", batchCode: "P-A" }),
    );
  });

  test("allows a free room", () => {
    expect(codes(base({ room: room5, students: 6 }))).not.toContain("room_busy");
  });

  test("refuses when the teacher does not work on that day", () => {
    expect(codes(base({ dates: ["2027-01-06"] }))).toContain("teacher_unavailable");
  });

  test("allows a day the teacher works", () => {
    expect(codes(base({ dates: ["2027-01-05"] }))).not.toContain("teacher_unavailable");
  });

  test("refuses an evening for a teacher who does not teach evenings", () => {
    expect(codes(base({ teacher: lin, courseId: "model", slot: nvEvening }))).toContain("teacher_no_evening");
  });

  test("allows an evening for a teacher who can teach evenings", () => {
    expect(codes(base({ slot: nvEvening }))).not.toContain("teacher_no_evening");
  });

  test("refuses a course the teacher cannot teach", () => {
    expect(codes(base({ courseId: "portfolio" }))).toContain("teacher_cannot_teach_course");
  });

  test("allows a course the teacher can teach", () => {
    expect(codes(base({ courseId: "architecture" }))).not.toContain("teacher_cannot_teach_course");
  });

  test("refuses more teaching days in that week than the school allows", () => {
    const sessions = ["2027-01-04", "2027-01-05", "2027-01-07", "2027-01-08"].map((date, index) =>
      session({ date, batchId: `b${index}`, batchCode: `B${index}`, slotId: "other-slot" }),
    );
    expect(codes(base({ dates: ["2027-01-09"], sessions }))).toContain("too_many_teaching_days");
  });

  test("allows a teaching day within the school limit", () => {
    const sessions = ["2027-01-04", "2027-01-05", "2027-01-07"].map((date, index) =>
      session({ date, batchId: `b${index}`, batchCode: `B${index}`, slotId: "other-slot" }),
    );
    expect(codes(base({ dates: ["2027-01-08"], sessions }))).not.toContain("too_many_teaching_days");
  });

  test("refuses a 1.5-hour session when 24 hours are already placed in a 25-hour week", () => {
    const sessions = Array.from({ length: 16 }, (_, index) =>
      session({
        date: "2027-01-04",
        batchId: `h${index}`,
        batchCode: `H${index}`,
        slotId: `slot-${index}`,
      }),
    );
    expect(codes(base({ sessions }))).toContain("over_hour_limit");
  });

  test("allows a session that stays within the weekly hour limit", () => {
    const sessions = Array.from({ length: 15 }, (_, index) =>
      session({
        date: "2027-01-04",
        batchId: `h${index}`,
        batchCode: `H${index}`,
        slotId: `slot-${index}`,
      }),
    );
    expect(codes(base({ sessions }))).not.toContain("over_hour_limit");
  });

  test("refuses a holiday or a closed day", () => {
    expect(
      codes(base({ dates: ["2027-04-12"], holidays: [{ date: "2027-04-12", name: "Thingyan" }] })),
    ).toContain("holiday_or_closed");
    expect(codes(base({ dates: ["2027-01-06"] }))).toContain("holiday_or_closed");
  });

  test("allows an open weekday that is not a holiday", () => {
    expect(codes(base({ dates: ["2027-01-04"] }))).not.toContain("holiday_or_closed");
  });

  test("refuses more students than seats", () => {
    expect(codes(base({ room: room5, students: 10 }))).toContain("too_many_students");
  });

  test("allows a class that fits the seats", () => {
    expect(codes(base({ room: room5, students: 6 }))).not.toContain("too_many_students");
  });

  test("returns every problem, not only the first", () => {
    const problems = codes(
      base({
        teacher: lin,
        courseId: "architecture",
        room: room5,
        students: 10,
        dates: ["2027-01-06"],
        slot: nvEvening,
      }),
    );
    expect(problems).toEqual(
      expect.arrayContaining([
        "teacher_cannot_teach_course",
        "teacher_no_evening",
        "too_many_students",
        "holiday_or_closed",
        "teacher_unavailable",
      ]),
    );
  });

  test("counts hours in a week that crosses a month", () => {
    const sessions = Array.from({ length: 16 }, (_, index) =>
      session({
        date: "2027-01-29",
        batchId: `h${index}`,
        batchCode: `H${index}`,
        slotId: `slot-${index}`,
      }),
    );
    expect(codes(base({ dates: ["2027-01-29"], sessions }))).toContain("over_hour_limit");
    expect(codes(base({ dates: ["2027-02-01"], sessions }))).not.toContain("over_hour_limit");
  });

  test("counts hours in a week that crosses a year", () => {
    const sessions = Array.from({ length: 16 }, (_, index) =>
      session({
        date: "2026-12-31",
        batchId: `h${index}`,
        batchCode: `H${index}`,
        slotId: `slot-${index}`,
      }),
    );
    expect(codes(base({ dates: ["2027-01-01"], sessions, teacher: { ...hnin, availableWeekdays: [1, 2, 4, 5] } }))).toContain(
      "over_hour_limit",
    );
  });
});

describe("Hill School rules", () => {
  function hillBase(overrides: Partial<CheckPlacementInput> = {}): CheckPlacementInput {
    return {
      teacher: hillTeacher,
      room: hillRoom,
      courseId: "hill-drawing",
      dates: ["2027-01-04"],
      slot: hillSlot,
      students: 8,
      settings: hillSettings,
      holidays: [],
      sessions: [],
      ...overrides,
    };
  }

  test("allows a weekday class that fits Hill School settings", () => {
    expect(checkPlacement(hillBase())).toEqual([]);
  });

  test("refuses a weekend class because Hill School is closed", () => {
    expect(codes(hillBase({ dates: ["2027-01-02"] }))).toContain("holiday_or_closed");
  });

  test("refuses more than Hill School's teaching day limit", () => {
    const sessions = ["2027-01-04", "2027-01-05", "2027-01-07"].map((date, index) =>
      session({
        date,
        batchId: `hb${index}`,
        batchCode: `HB${index}`,
        slotId: "other",
        teacherId: hillTeacher.id,
        teacherName: hillTeacher.name,
        roomId: hillRoom.id,
        roomName: hillRoom.name,
        hours: 1,
      }),
    );
    expect(codes(hillBase({ dates: ["2027-01-08"], sessions }))).toContain("too_many_teaching_days");
  });

  test("allows a 1-hour session that stays within the Hill School hour limit", () => {
    const sessions = Array.from({ length: 15 }, (_, index) =>
      session({
        date: "2027-01-04",
        batchId: `hh${index}`,
        batchCode: `HH${index}`,
        slotId: `slot-${index}`,
        teacherId: hillTeacher.id,
        teacherName: hillTeacher.name,
        hours: 1,
      }),
    );
    expect(codes(hillBase({ sessions }))).not.toContain("over_hour_limit");
  });

  test("refuses a 1-hour session when the Hill School week is already full", () => {
    const sessions = Array.from({ length: 16 }, (_, index) =>
      session({
        date: "2027-01-04",
        batchId: `hh${index}`,
        batchCode: `HH${index}`,
        slotId: `slot-${index}`,
        teacherId: hillTeacher.id,
        teacherName: hillTeacher.name,
        hours: 1,
      }),
    );
    expect(codes(hillBase({ sessions }))).toContain("over_hour_limit");
  });
});

describe("findFree", () => {
  test("returns free teachers and rooms, and busy teachers with the reason", () => {
    const result = findFree({
      dates: ["2027-01-04"],
      slot: nvSlot,
      teachers: [hnin, lin],
      rooms: [room1, room5],
      sessions: [session({ date: "2027-01-04", batchId: "ada", batchCode: "AD-A" })],
      settings: nvSettings,
      holidays: [],
    });
    expect(result.freeTeachers.map((item) => item.name)).toEqual(["Ko Lin"]);
    expect(result.busyTeachers[0]?.problems.some((problem) => problem.code === "teacher_busy")).toBe(true);
    expect(result.freeRooms.map((item) => item.name)).toEqual(["Room 5"]);
    expect(result.roomsInUse).toEqual([
      expect.objectContaining({ name: "Room 1", batchCode: "AD-A", date: "2027-01-04" }),
    ]);
  });

  test("with several dates, keeps only teachers and rooms free on all of them", () => {
    const result = findFree({
      dates: ["2027-01-04", "2027-01-05"],
      slot: nvSlot,
      teachers: [hnin, lin],
      rooms: [room1, room5],
      sessions: [
        session({ date: "2027-01-05", batchId: "ada", batchCode: "AD-A", roomId: room5.id, roomName: room5.name }),
      ],
      settings: nvSettings,
      holidays: [],
    });
    expect(result.freeTeachers.map((item) => item.name)).toEqual(["Ko Lin"]);
    expect(result.freeRooms.map((item) => item.name)).toEqual(["Room 1"]);
  });
});
