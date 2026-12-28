import { describe, expect, test } from "vitest";
import { nextClassTime } from "./class-times";

describe("nextClassTime", () => {
  test("starts after the last class time, with the same length", () => {
    expect(
      nextClassTime([
        { start: "09:00", end: "10:30", evening: false },
        { start: "17:00", end: "18:30", evening: true },
      ]),
    ).toEqual({ start: "19:00", end: "20:30", evening: true });
  });

  test("does not mark a new morning time as evening", () => {
    expect(nextClassTime([{ start: "09:00", end: "10:00", evening: false }])).toEqual({
      start: "10:30",
      end: "11:30",
      evening: false,
    });
  });
});
