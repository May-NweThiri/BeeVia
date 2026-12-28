import { dayLabel } from "./timetable";

export type PublishChangeRow = {
  batch_id: string;
  batch_code: string;
  course: string;
  date: string;
  room: string;
  teacher: string | null;
  start_time: string;
};

export type PublishChangeItem = {
  kind: "added" | "moved" | "cancelled";
  batchId: string;
  batchCode: string;
  course: string;
  date: string;
  room: string;
  teacher: string | null;
  startTime: string;
};

export function publishChangeItems(published: PublishChangeRow[], draft: PublishChangeRow[]): PublishChangeItem[] {
  const publishedByKey = new Map(published.map((row) => [changeKey(row), row]));
  const draftByKey = new Map(draft.map((row) => [changeKey(row), row]));
  const items: PublishChangeItem[] = [];

  for (const row of draft) {
    const before = publishedByKey.get(changeKey(row));
    if (!before) {
      items.push(itemFrom(row, "added"));
      continue;
    }
    if (before.room !== row.room || before.start_time !== row.start_time || before.teacher !== row.teacher) {
      items.push(itemFrom(row, "moved"));
    }
  }
  for (const row of published) {
    if (!draftByKey.has(changeKey(row))) items.push(itemFrom(row, "cancelled"));
  }
  return items;
}

export function groupPublishChanges(items: PublishChangeItem[]) {
  const groups = new Map<string, PublishChangeItem[]>();
  for (const item of items) {
    const key = [item.kind, item.batchId, item.room, item.startTime, item.teacher ?? ""].join("|");
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  return [...groups.values()]
    .map((group) => {
      const dates = group.map((item) => item.date).sort();
      return { first: dates[0], sentence: sentenceFor(group[0], dates[0], dates[dates.length - 1]) };
    })
    .sort((a, b) => a.first.localeCompare(b.first) || a.sentence.localeCompare(b.sentence))
    .map((item) => ({ sentence: item.sentence }));
}

function changeKey(row: PublishChangeRow) {
  return `${row.batch_id}:${row.date}`;
}

function itemFrom(row: PublishChangeRow, kind: PublishChangeItem["kind"]): PublishChangeItem {
  return {
    kind,
    batchId: row.batch_id,
    batchCode: row.batch_code,
    course: row.course,
    date: row.date,
    room: row.room,
    teacher: row.teacher,
    startTime: row.start_time,
  };
}

function sentenceFor(item: PublishChangeItem, start: string, end: string) {
  const when = start === end ? `on ${dayLabel(start)}` : `from ${dayLabel(start)} to ${dayLabel(end)}`;
  const time = item.startTime.slice(0, 5);
  if (item.kind === "added") {
    return `${item.course} ${item.batchCode} is added ${when} at ${time} in ${item.room}.`;
  }
  if (item.kind === "moved") {
    return `${item.course} ${item.batchCode} ${when} moves to ${item.room} at ${time}${item.teacher ? ` with ${item.teacher}` : ""}.`;
  }
  return `${item.course} ${item.batchCode} ${when} at ${time} in ${item.room} is cancelled.`;
}
