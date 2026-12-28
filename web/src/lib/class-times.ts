export type ClassTime = { start: string; end: string; evening: boolean };

function toMinutes(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function fromMinutes(total: number) {
  const clamped = Math.max(0, Math.min(total, 23 * 60 + 59));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function nextClassTime(times: ClassTime[]): ClassTime {
  if (times.length === 0) {
    return { start: "09:00", end: "10:30", evening: false };
  }

  const last = [...times].sort((a, b) => a.start.localeCompare(b.start)).at(-1)!;
  const duration = Math.max(toMinutes(last.end) - toMinutes(last.start), 30);
  let startMin = toMinutes(last.end) + 30;
  let endMin = startMin + duration;
  if (endMin > 23 * 60 + 59) {
    startMin = toMinutes(last.end);
    endMin = Math.min(startMin + duration, 23 * 60 + 59);
  }
  if (endMin <= startMin) {
    startMin = Math.max(0, 23 * 60 + 59 - duration);
    endMin = 23 * 60 + 59;
  }

  const start = fromMinutes(startMin);
  const eveningStart = times
    .filter((time) => time.evening)
    .map((time) => time.start)
    .sort()[0];

  return {
    start,
    end: fromMinutes(endMin),
    evening: Boolean(eveningStart && start >= eveningStart),
  };
}
