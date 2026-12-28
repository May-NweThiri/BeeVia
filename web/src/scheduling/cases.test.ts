import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { checkTimetable, sessionsFromPlacements, type TimetableCheckInput } from "./timetable-check";

const folder = path.resolve(__dirname, "../../../shared/rule-cases");

type CaseFile = TimetableCheckInput & {
  id: string;
  school: { closedWeekdays: number[]; maxTeachingDaysPerWeek: number };
  expectOk: boolean;
  expectDates?: string[];
};

function loadCase(file: string): TimetableCheckInput & { expectOk: boolean; expectDates?: string[]; id: string } {
  const raw = JSON.parse(readFileSync(path.join(folder, file), "utf8")) as CaseFile;
  return {
    id: raw.id,
    settings: raw.school,
    holidays: raw.holidays,
    teachers: raw.teachers,
    rooms: raw.rooms,
    slots: raw.slots,
    courses: raw.courses,
    batches: raw.batches,
    placements: raw.placements,
    lockedFromStart: raw.lockedFromStart,
    expectOk: raw.expectOk,
    expectDates: raw.expectDates,
  };
}

describe("shared rule cases", () => {
  const files = readdirSync(folder).filter((file) => file.endsWith(".json"));
  test("the shared folder has cases", () => {
    expect(files.length).toBeGreaterThan(0);
  });
  for (const file of files) {
    test(file, () => {
      const item = loadCase(file);
      const problems = checkTimetable(item);
      expect(problems.length === 0).toBe(item.expectOk);
      if (item.expectDates) {
        const dates = sessionsFromPlacements(item)
          .filter((session) => session.batchId === item.batches[0].id)
          .map((session) => session.date);
        expect(dates).toEqual(item.expectDates);
      }
    });
  }
});
