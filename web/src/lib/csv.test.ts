import { expect, test } from "vitest";
import { parseCsv } from "./csv";

test("reads UTF-8 names, including Burmese, and a Notion-style quoted comma", () => {
  const table = parseCsv('\uFEFFName,Days\n"မြတ်သူ","Monday, Tuesday"\n');
  expect(table.headers).toEqual(["Name", "Days"]);
  expect(table.rows[0]).toEqual(["မြတ်သူ", "Monday, Tuesday"]);
});
