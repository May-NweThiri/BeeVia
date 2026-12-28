import { describe, expect, test } from "vitest";
import { burmeseDayLabel, isBurmeseFullMoon } from "./burmese-calendar";

describe("Burmese full moon dates", () => {
  test("24 March 2024 is the Tabaung full moon, as published by timeanddate.com for Myanmar 2024", () => {
    expect(isBurmeseFullMoon("2024-03-24")).toBe(true);
    expect(burmeseDayLabel("2024-03-24")).toBe("Tabaung, full moon");
  });

  test("20 July 2024 is the Waso full moon, as published by timeanddate.com for Myanmar 2024", () => {
    expect(isBurmeseFullMoon("2024-07-20")).toBe(true);
    expect(burmeseDayLabel("2024-07-20")).toBe("Waso, full moon");
  });

  test("15 November 2024 is the Tazaungmon full moon, as published by timeanddate.com for Myanmar 2024", () => {
    expect(isBurmeseFullMoon("2024-11-15")).toBe(true);
    expect(burmeseDayLabel("2024-11-15")).toBe("Tazaungmon, full moon");
  });

  test("11 May 2025 is the Kason full moon, as published by timeanddate.com for Myanmar 2025", () => {
    expect(isBurmeseFullMoon("2025-05-11")).toBe(true);
    expect(burmeseDayLabel("2025-05-11")).toBe("Kason, full moon");
  });

  test("9 July 2025 is the Waso full moon, as published by timeanddate.com for Myanmar 2025", () => {
    expect(isBurmeseFullMoon("2025-07-09")).toBe(true);
    expect(burmeseDayLabel("2025-07-09")).toBe("Waso, full moon");
  });

  test("30 April 2026 is the Kason full moon, as published by Myanmar Civil Aviation AIC 03/2026", () => {
    expect(isBurmeseFullMoon("2026-04-30")).toBe(true);
    expect(burmeseDayLabel("2026-04-30")).toBe("Kason, full moon");
  });
});
