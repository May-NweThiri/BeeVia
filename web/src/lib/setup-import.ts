import "server-only";
import type { Actor } from "./access";
import { parseCsv, type CsvTable } from "./csv";
import { COURSE_COLOURS } from "./course-colours";
import { IMPORT_FIELDS, type ImportKind } from "./import-fields";
import { listCourses, listTeachers } from "./setup-read";
import { saveBatch, saveCourse, saveRoom, saveTeacher, SetupError } from "./setup-save";
import { weekdayNumber } from "./weekdays";

export { IMPORT_FIELDS, type ImportKind };

export type MappedRow = {
  line: number;
  values: Record<string, string>;
  problems: string[];
  skip: boolean;
};

function cell(row: string[], index: number) {
  return index >= 0 ? (row[index] ?? "").trim() : "";
}

function yes(value: string) {
  return ["yes", "y", "true", "1"].includes(value.trim().toLowerCase());
}

function isoDate(value: string) {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const named = trimmed.match(/^([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})$/);
  if (named) {
    const months = [
      "january",
      "february",
      "march",
      "april",
      "may",
      "june",
      "july",
      "august",
      "september",
      "october",
      "november",
      "december",
    ];
    const month = months.indexOf(named[1].toLowerCase()) + 1;
    if (month > 0) {
      return `${named[3]}-${String(month).padStart(2, "0")}-${named[2].padStart(2, "0")}`;
    }
  }
  return "";
}

export function previewImport(
  kind: ImportKind,
  text: string,
  mapping: Record<string, number>,
  existingKeys: string[],
): { table: CsvTable; rows: MappedRow[] } {
  const table = parseCsv(text);
  const rows = table.rows.map((row, index) => {
    const values: Record<string, string> = {};
    for (const field of IMPORT_FIELDS[kind]) {
      values[field.key] = cell(row, mapping[field.key] ?? -1);
    }
    const problems: string[] = [];
    if (kind === "teachers") {
      if (!values.name) problems.push("Please type a name.");
      if (!values.days) problems.push("Please type the days.");
    }
    if (kind === "rooms") {
      if (!values.number) problems.push("Please type a room number.");
      if (!values.name) problems.push("Please type a room name.");
      if (!values.seats) problems.push("Please type the seats.");
    }
    if (kind === "courses") {
      if (!values.name) problems.push("Please type a course name.");
      if (!values.weeks) problems.push("Please type the weeks.");
      if (!values.sessionsPerWeek) problems.push("Please type the sessions a week.");
    }
    if (kind === "batches") {
      if (!values.code) problems.push("Please type a batch code.");
      if (!values.course) problems.push("Please type a course.");
      if (!values.startDate) problems.push("Please type a start date.");
      else if (!isoDate(values.startDate)) problems.push("Please type a start date as year-month-day.");
      if (!values.endDate) problems.push("Please type an end date.");
      else if (!isoDate(values.endDate)) problems.push("Please type an end date as year-month-day.");
    }
    const key = (kind === "rooms" ? values.number : kind === "batches" ? values.code : values.name).toLowerCase();
    const skip = Boolean(key) && existingKeys.includes(key);
    if (skip) problems.push("This row is already in the school, so it will be left as it is.");
    return { line: index + 2, values, problems, skip };
  });
  return { table, rows };
}

export async function existingImportKeys(actor: Actor, kind: ImportKind) {
  if (kind === "teachers") return (await listTeachers(actor)).map((row) => row.name.toLowerCase());
  if (kind === "rooms") {
    const { listRooms } = await import("./setup-read");
    return (await listRooms(actor)).map((row) => String(row.number));
  }
  if (kind === "courses") return (await listCourses(actor)).map((row) => row.name.toLowerCase());
  const { listBatches } = await import("./setup-read");
  return (await listBatches(actor)).map((row) => row.code.toLowerCase());
}

export async function runImport(actor: Actor, kind: ImportKind, text: string, mapping: Record<string, number>) {
  const existing = await existingImportKeys(actor, kind);
  const preview = previewImport(kind, text, mapping, existing);
  const courses = await listCourses(actor);
  let saved = 0;
  const problems: MappedRow[] = [];

  for (const row of preview.rows) {
    if (row.skip) continue;
    if (row.problems.length > 0) {
      problems.push(row);
      continue;
    }
    try {
      if (kind === "teachers") {
        const courseIds = row.values.courses
          .split(/[,;]/)
          .map((name) => name.trim())
          .filter(Boolean)
          .map((name) => courses.find((course) => course.name.toLowerCase() === name.toLowerCase())?.id)
          .filter((id): id is string => Boolean(id));
        const days = row.values.days
          .split(/[,;]/)
          .map((day) => weekdayNumber(day))
          .filter((day): day is number => day !== null);
        if (days.length === 0) {
          problems.push({ ...row, problems: ["Please type the days."] });
          continue;
        }
        await saveTeacher(actor, {
          name: row.values.name,
          courseIds,
          weeklyHourLimit: row.values.weeklyHourLimit || "20",
          evenings: yes(row.values.evenings),
          days,
        });
      } else if (kind === "rooms") {
        await saveRoom(actor, row.values as { number: string; name: string; seats: string });
      } else if (kind === "courses") {
        const colour =
          COURSE_COLOURS.find((item) => item.label.toLowerCase() === row.values.colour.toLowerCase())?.id ??
          COURSE_COLOURS[0].id;
        await saveCourse(actor, {
          name: row.values.name,
          weeks: row.values.weeks,
          sessionsPerWeek: row.values.sessionsPerWeek,
          colour,
        });
      } else {
        const course = courses.find((item) => item.name.toLowerCase() === row.values.course.toLowerCase());
        if (!course) {
          problems.push({ ...row, problems: ["That course is not in this school."] });
          continue;
        }
        await saveBatch(actor, {
          code: row.values.code,
          courseId: course.id,
          startDate: isoDate(row.values.startDate) || row.values.startDate,
          endDate: isoDate(row.values.endDate) || row.values.endDate,
          expectedStudents: row.values.expectedStudents || "8",
          minimumStudents: row.values.minimumStudents || "4",
          totalSessions: row.values.totalSessions,
        });
      }
      saved += 1;
    } catch (error) {
      problems.push({
        ...row,
        problems: [error instanceof SetupError ? error.message : "This row could not be saved."],
      });
    }
  }

  return { saved, problems };
}
