import { describe, expect, test } from "vitest";
import { APP_NAME, APP_TAGLINE, AREA_MANAGE, PRODUCT_CREDIT } from "./brand";
import { COURSE_COLOURS } from "./course-colours";

describe("brand", () => {
  test("keeps the app name and tagline in one place", () => {
    expect(APP_NAME).toBe("AcadeHive");
    expect(APP_TAGLINE).toBe("One Hive. Connected Education.");
    expect(AREA_MANAGE).toBe("AcadeHive Manage");
    expect(PRODUCT_CREDIT).toBe("A product by TechHive Innovation");
  });
});

describe("course colours", () => {
  test("offers the six ready-made pairs", () => {
    expect(COURSE_COLOURS).toHaveLength(6);
    expect(COURSE_COLOURS.map((item) => item.label)).toEqual([
      "Architecture Drawing",
      "Portfolio",
      "Model Making",
      "Software",
      "Children's Art",
      "Junior Drawing",
    ]);
  });
});
