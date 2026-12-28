export const WEEKDAYS = [
  { n: 1, label: "Monday" },
  { n: 2, label: "Tuesday" },
  { n: 3, label: "Wednesday" },
  { n: 4, label: "Thursday" },
  { n: 5, label: "Friday" },
  { n: 6, label: "Saturday" },
  { n: 7, label: "Sunday" },
] as const;

export function weekdayName(day: number) {
  return WEEKDAYS.find((item) => item.n === day)?.label ?? String(day);
}

export function weekdayNumber(value: string) {
  const trimmed = value.trim().toLowerCase();
  const named = WEEKDAYS.find((item) => item.label.toLowerCase() === trimmed || item.label.slice(0, 3).toLowerCase() === trimmed);
  if (named) return named.n;
  const number = Number(trimmed);
  return number >= 1 && number <= 7 ? number : null;
}

export function isoWeekday(date: string) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}
