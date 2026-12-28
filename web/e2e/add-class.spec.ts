import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Hive-local-2027");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("banner").or(page.getByText("You cannot use this school yet."))).toBeVisible({
    timeout: 15000,
  });
}

test("an admin can open Add class and combine days", async ({ page }) => {
  await signIn(page, "nilar@example.test");
  await page.goto("/timetable");
  await page.getByRole("link", { name: "Add class" }).click();
  await expect(page.getByRole("heading", { name: "Add a class" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back" })).toBeVisible();
  await expect(page.getByText("Choose the class name, batch, dates, teacher, room, days and time.")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Add a room" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Classes" })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Class name" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Batch" })).toBeVisible();
  await expect(page.getByLabel("Start date")).toBeVisible();
  await expect(page.getByLabel("End date")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Teacher" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Room" })).toBeVisible();
  await page.getByRole("button", { name: "Monday" }).click();
  await page.getByRole("button", { name: "Tuesday" }).click();
  await expect(page.getByRole("button", { name: "Monday" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Tuesday" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Architecture Drawing meets 2 days a week. Monday and Tuesday")).toBeVisible();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/timetable/);
});

test("an admin can open Edit for a class", async ({ page }) => {
  await signIn(page, "nilar@example.test");
  await page.goto("/add-class");
  const batchId = await page.getByRole("combobox", { name: "Batch" }).locator("option", { hasText: "AD-A" }).getAttribute("value");
  await page.goto(`/add-class/${batchId}`);
  await expect(page.getByRole("heading", { name: /Edit / })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete" })).toBeVisible();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "Add a class" })).toBeVisible();
});

test("Hill School Add class shows only Hill School rooms", async ({ page }) => {
  await signIn(page, "aung@example.test");
  await page.goto("/add-class");
  await expect(page.getByRole("heading", { name: "Add a class" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Room" }).getByRole("option", { name: "Hill Room 1", exact: true })).toHaveCount(1);
  await expect(page.getByRole("combobox", { name: "Room" }).getByRole("option", { name: "Room 1", exact: true })).toHaveCount(0);
});

test("setup teachers have Pause, and a deleted teacher leaves the list", async ({ page }) => {
  await signIn(page, "nilar@example.test");
  await page.goto("/setup/teachers");
  await expect(page.getByRole("navigation", { name: "Setup" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Edit" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Pause" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete" }).first()).toBeVisible();
  await expect(page.getByText("Ma Su")).toHaveCount(0);
  await page.getByRole("link", { name: "Add" }).click();
  await page.getByLabel("Name").fill("U Test Pause");
  await page.getByRole("button", { name: "Monday" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Teachers" })).toBeVisible();
  const row = page.getByRole("listitem").filter({ hasText: "U Test Pause" });
  await expect(row.getByRole("button", { name: "Pause" })).toBeVisible();
  await row.getByRole("button", { name: "Pause" }).click();
  await expect(row.getByText("Paused")).toBeVisible();
  await expect(row.getByRole("button", { name: "Resume" })).toBeVisible();
  await row.getByRole("button", { name: "Resume" }).click();
  await expect(row.getByRole("button", { name: "Pause" })).toBeVisible();
  await row.getByRole("button", { name: "Delete" }).click();
  await row.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByText("U Test Pause")).toHaveCount(0);
});

test("setup rooms have Back, Edit and Delete", async ({ page }) => {
  await signIn(page, "nilar@example.test");
  await page.goto("/setup/rooms");
  await expect(page.getByRole("link", { name: "Back" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete" }).first()).toBeVisible();
  await expect(page.getByText("Inactive")).toHaveCount(0);
  await page.getByRole("link", { name: "Add" }).click();
  await expect(page.getByRole("heading", { name: "Add a room" })).toBeVisible();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "Rooms" })).toBeVisible();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "Setup" })).toBeVisible();
});

test("Build timetable starts with the course and then the batch", async ({ page }) => {
  await signIn(page, "nilar@example.test");
  await page.goto("/timetable");
  await page.getByRole("link", { name: "Build timetable" }).click();
  await expect(page.getByRole("heading", { name: "Build timetable" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Course" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Batch" })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Course" }).selectOption({ label: "Software" });
  await expect(page.getByRole("combobox", { name: "Batch" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Batch" }).getByRole("option", { name: "SW-OPEN" })).toHaveCount(1);
  await expect(page.getByRole("combobox", { name: "Batch" }).getByRole("option", { name: "AD-A" })).toHaveCount(0);
});

test("Build timetable can create a batch and then show rooms and teachers", async ({ page }) => {
  await signIn(page, "nilar@example.test");
  await page.goto("/build");
  await page.getByRole("combobox", { name: "Course" }).selectOption({ label: "Intensive Architecture" });
  await expect(page.getByRole("combobox", { name: "Batch" })).toBeVisible();
  await page.getByLabel("Batch number").fill("IA-NEW");
  await page.getByRole("button", { name: "Create this batch" }).click();
  await expect(page.getByText("Created batch IA-NEW.")).toBeVisible();
  await page.getByLabel("Start date").fill("2027-01-04");
  await page.getByLabel("End date").fill("2027-01-29");
  await expect(page.getByText("Choose the days and the time. Then the available rooms and teachers appear.")).toBeVisible();
  await page.getByRole("button", { name: "Monday" }).click();
  await page.getByRole("button", { name: "Thursday" }).click();
  await page.getByRole("button", { name: /15:00.?16:30/ }).click();
  await expect(page.getByRole("combobox", { name: "Room" })).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole("combobox", { name: "Room" }).getByRole("option", { name: "Room 1" })).toHaveCount(1);
  await expect(page.getByRole("combobox", { name: "Teacher" }).getByRole("option", { name: "Daw Hnin" })).toHaveCount(1);
});

test("saving a built class opens the draft on that room and day", async ({ page }) => {
  await signIn(page, "nilar@example.test");
  await page.goto("/build");
  await page.getByRole("combobox", { name: "Course" }).selectOption({ label: "Software" });
  await page.getByRole("combobox", { name: "Batch" }).selectOption({ label: "SW-OPEN" });
  await page.getByLabel("Start date").fill("2027-01-04");
  await page.getByLabel("End date").fill("2027-01-29");
  await page.getByRole("button", { name: "Monday" }).click();
  await page.getByRole("button", { name: "Friday" }).click();
  await page.getByRole("button", { name: /15:00.?16:30/ }).click();
  await expect(page.getByRole("combobox", { name: "Room" })).toBeVisible({ timeout: 10000 });
  const room = page.getByRole("combobox", { name: "Room" });
  const roomName = await room.locator("option").nth(1).textContent();
  await room.selectOption({ index: 1 });
  await page.getByRole("combobox", { name: "Teacher" }).selectOption({ index: 1 });
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/timetable\?/, { timeout: 15000 });
  await expect(page).toHaveURL(/version=draft/);
  await expect(page).toHaveURL(/week=2027-01-04/);
  await expect(page).toHaveURL(/day=2027-01-04/);
  await expect(page.getByRole("heading", { name: roomName ?? "Room" })).toBeVisible();
  await expect(page.getByText("Software").first()).toBeVisible();
});

test("Hill School Build timetable shows only Hill School batches", async ({ page }) => {
  await signIn(page, "aung@example.test");
  await page.goto("/build");
  await page.getByRole("combobox", { name: "Course" }).selectOption({ label: "Hill Drawing" });
  await expect(page.getByRole("combobox", { name: "Batch" }).getByRole("option", { name: "HILL-A" })).toHaveCount(1);
  await expect(page.getByRole("combobox", { name: "Batch" }).getByRole("option", { name: "SW-OPEN" })).toHaveCount(0);
});

test("a teacher cannot open Build timetable", async ({ page }) => {
  await signIn(page, "hnin@example.test");
  await page.goto("/build");
  await expect(page.getByRole("heading", { name: "You cannot open this page." })).toBeVisible();
});

test("a teacher cannot open Add class", async ({ page }) => {
  await signIn(page, "hnin@example.test");
  await page.goto("/add-class");
  await expect(page.getByRole("heading", { name: "You cannot open this page." })).toBeVisible();
});
