export function batchHasEnded(endDate: string, today: string) {
  return Boolean(endDate) && today > endDate;
}
