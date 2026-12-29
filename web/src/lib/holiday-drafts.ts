import "server-only";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export type DraftHoliday = { date: string; name: string };
export type DraftRegion = { code: string; name: string };
type DraftFile = { region: string; name: string; years: Record<string, DraftHoliday[]> };

function draftsDir() {
  const fromWeb = path.resolve(process.cwd(), "../db/holiday-drafts");
  const fromRoot = path.resolve(process.cwd(), "db/holiday-drafts");
  return existsSync(fromWeb) ? fromWeb : fromRoot;
}

function readIndex(): DraftRegion[] {
  return JSON.parse(readFileSync(path.join(draftsDir(), "index.json"), "utf8")) as DraftRegion[];
}

export function listDraftRegions(): DraftRegion[] {
  return readIndex()
    .filter((item) => !item.code.includes("-"))
    .sort((a, b) => {
      if (a.code === "MM") return -1;
      if (b.code === "MM") return 1;
      return a.name.localeCompare(b.name);
    });
}

export function isKnownRegion(code: string) {
  return readIndex().some((item) => item.code === code);
}

export function regionName(code: string) {
  return readIndex().find((item) => item.code === code)?.name ?? code;
}

export function readDraft(region: string, year: number): DraftHoliday[] {
  const file = path.join(draftsDir(), `${region}.json`);
  if (!existsSync(file)) return [];
  const draft = JSON.parse(readFileSync(file, "utf8")) as DraftFile;
  return draft.years[String(year)] ?? [];
}

export function readDraftYear(region: string, year: number) {
  return readDraft(region, year);
}
