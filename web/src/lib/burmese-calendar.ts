import { fromGregorian, monthNameOf } from "@winmetta/myanmar-calendar";

const PHASE: Record<string, string> = {
  waxing: "waxing",
  full: "full moon",
  waning: "waning",
  new: "new moon",
};

export function burmeseDayLabel(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  const info = fromGregorian(year, month, day);
  const monthName = monthNameOf(info, "en").replace(/^Late /, "");
  return `${monthName}, ${PHASE[info.moonPhase] ?? info.moonPhase}`;
}

export function isBurmeseFullMoon(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return fromGregorian(year, month, day).moonPhase === "full";
}
