export type ImportKind = "teachers" | "rooms" | "courses" | "batches";

export type ImportField = { key: string; label: string; names: string[] };

export const IMPORT_FIELDS: Record<ImportKind, ImportField[]> = {
  teachers: [
    { key: "name", label: "Name", names: ["name", "teacher"] },
    { key: "courses", label: "Courses", names: ["course"] },
    { key: "weeklyHourLimit", label: "Weekly hours", names: ["hour", "weekly"] },
    { key: "evenings", label: "Evenings", names: ["evening"] },
    { key: "days", label: "Days", names: ["day"] },
  ],
  rooms: [
    { key: "number", label: "Number", names: ["number", "room"] },
    { key: "name", label: "Name", names: ["name"] },
    { key: "seats", label: "Seats", names: ["seat"] },
  ],
  courses: [
    { key: "name", label: "Name", names: ["name", "course"] },
    { key: "weeks", label: "Weeks", names: ["week"] },
    { key: "sessionsPerWeek", label: "Sessions a week", names: ["session"] },
    { key: "colour", label: "Colour", names: ["colour", "color"] },
  ],
  batches: [
    { key: "code", label: "Code", names: ["code", "batch"] },
    { key: "course", label: "Course", names: ["course"] },
    { key: "startDate", label: "Start date", names: ["start"] },
    { key: "endDate", label: "End date", names: ["end"] },
    { key: "expectedStudents", label: "Expected students", names: ["expected"] },
    { key: "minimumStudents", label: "Minimum students", names: ["minimum"] },
    { key: "totalSessions", label: "Total sessions", names: ["total", "session"] },
  ],
};
