import { describe, expect, test } from "vitest";
import { batchHasEnded } from "./batch-code";

describe("batch end date", () => {
  test("a batch has ended after its end date", () => {
    expect(batchHasEnded("2026-12-27", "2026-12-28")).toBe(true);
    expect(batchHasEnded("2026-12-28", "2026-12-28")).toBe(false);
  });
});
