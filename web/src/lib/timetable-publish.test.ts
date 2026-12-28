import { describe, expect, test } from "vitest";
import { groupPublishChanges, publishChangeItems } from "./timetable-publish";

const row = {
  batch_id: "jd-b",
  batch_code: "JD-B",
  course: "Junior Drawing",
  room: "Room 5",
  teacher: "Daw Mya",
  start_time: "11:00:00",
};

describe("publish changes", () => {
  test("a moved class shows only its start date and end date", () => {
    const published = [
      { ...row, date: "2027-01-02", room: "Room 1" },
      { ...row, date: "2027-01-03", room: "Room 1" },
      { ...row, date: "2027-01-09", room: "Room 1" },
    ];
    const draft = [
      { ...row, date: "2027-01-02" },
      { ...row, date: "2027-01-03" },
      { ...row, date: "2027-01-09" },
    ];
    expect(groupPublishChanges(publishChangeItems(published, draft))).toEqual([
      {
        sentence: "Junior Drawing JD-B from 2 January to 9 January moves to Room 5 at 11:00 with Daw Mya.",
      },
    ]);
  });

  test("an added class shows only its start date and end date", () => {
    const draft = [
      { ...row, batch_id: "ad-b", batch_code: "AD-B", course: "Architecture Drawing", date: "2027-01-07", room: "Room 1", teacher: "Daw Hnin", start_time: "15:00:00" },
      { ...row, batch_id: "ad-b", batch_code: "AD-B", course: "Architecture Drawing", date: "2027-01-14", room: "Room 1", teacher: "Daw Hnin", start_time: "15:00:00" },
    ];
    expect(groupPublishChanges(publishChangeItems([], draft))).toEqual([
      {
        sentence: "Architecture Drawing AD-B is added from 7 January to 14 January at 15:00 in Room 1.",
      },
    ]);
  });
});
