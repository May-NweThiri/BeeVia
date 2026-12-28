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

async function logOut(page: Page) {
  await page.getByRole("banner").locator("summary").click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
}

test("front page shows the three areas and the school request link", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("One Hive. Connected Education.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Manage/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Teach/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Learn/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Use AcadeHive at your school" })).toBeVisible();
  await expect(page.getByText("A product by TechHive Innovation")).toBeVisible();
});

test("an admin can open manage pages", async ({ page }) => {
  await signIn(page, "nilar@example.test");
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening), Nilar/ })).toBeVisible();
  await page.getByRole("link", { name: "Timetable" }).click();
  await expect(page).toHaveURL(/\/timetable/);
  await expect(page.getByRole("heading", { name: "Room 1" })).toBeVisible();
  await page.goto("/me");
  await expect(page.getByRole("heading", { name: "You cannot open this page." })).toBeVisible();
});

test("a teacher opens only their own page", async ({ page }) => {
  await signIn(page, "hnin@example.test");
  await expect(page.getByRole("heading", { name: "Hello, Daw Hnin" })).toBeVisible();
  await page.goto("/today");
  await expect(page.getByRole("heading", { name: "You cannot open this page." })).toBeVisible();
  await page.goto("/my-class");
  await expect(page.getByRole("heading", { name: "You cannot open this page." })).toBeVisible();
});

test("a student opens only their class", async ({ page }) => {
  await signIn(page, "mya@example.test");
  await expect(page.getByRole("heading", { name: "Hello, Mya Mya" })).toBeVisible();
  await page.goto("/today");
  await expect(page.getByRole("heading", { name: "You cannot open this page." })).toBeVisible();
  await page.goto("/me");
  await expect(page.getByRole("heading", { name: "You cannot open this page." })).toBeVisible();
});

test("a teacher cannot open another teacher's page by id", async ({ page }) => {
  await signIn(page, "nilar@example.test");
  await page.goto("/setup/teachers");
  const href = await page.getByRole("link", { name: /Ko Thet/ }).getAttribute("href");
  expect(href).toMatch(/^\/setup\/teachers\//);
  const teacherHref = href!.replace("/setup/teachers/", "/teachers/");
  await logOut(page);
  await signIn(page, "hnin@example.test");
  await expect(page.getByRole("heading", { name: "Hello, Daw Hnin" })).toBeVisible();
  await page.goto(teacherHref);
  await expect(page.getByRole("heading", { name: "You cannot open this page." })).toBeVisible();
  await page.goto("/me?teacher=not-this-teacher");
  await expect(page.getByRole("heading", { name: "You cannot open this page." })).toBeVisible();
});

test("a New Vision admin cannot open a Hill School teacher", async ({ page }) => {
  await signIn(page, "aung@example.test");
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening), Aung/ })).toBeVisible();
  await page.goto("/setup/teachers");
  const href = await page.getByRole("link", { name: /Daw Khin/ }).getAttribute("href");
  expect(href).toMatch(/^\/setup\/teachers\//);
  const teacherHref = href!.replace("/setup/teachers/", "/teachers/");
  await logOut(page);
  await signIn(page, "nilar@example.test");
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening), Nilar/ })).toBeVisible();
  await page.goto(teacherHref);
  await expect(page.getByRole("heading", { name: "You cannot open this page." })).toBeVisible();
});

test("an admin opens Setup from the person menu and the main menu keeps four links", async ({ page }) => {
  await signIn(page, "nilar@example.test");
  await expect(page.getByRole("navigation", { name: "AcadeHive Manage" }).getByRole("link")).toHaveCount(4);
  await page.getByRole("banner").locator("summary").click();
  await page.getByRole("link", { name: "Setup" }).click();
  await expect(page.getByRole("heading", { name: "Setup" })).toBeVisible();
  await page.goto("/setup/rooms");
  await expect(page.getByRole("heading", { name: "Rooms" })).toBeVisible();
  await page.goto("/setup");
  await page.getByRole("link", { name: "Teachers" }).first().click();
  await expect(page.getByRole("heading", { name: "Teachers" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Setup" })).toHaveCount(0);
});

test("a waiting school cannot be used", async ({ page }) => {
  await signIn(page, "waiting@example.test");
  await expect(page.getByText("You cannot use this school yet.")).toBeVisible();
  await page.goto("/today");
  await expect(page.getByText("You cannot use this school yet.")).toBeVisible();
});

test("style page shows every shared piece", async ({ page }) => {
  await page.goto("/style");
  await expect(page.getByRole("heading", { name: "Style" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save timetable" })).toBeVisible();
});

test("school class times can add a free time and have no Evening buttons", async ({ page }) => {
  await signIn(page, "nilar@example.test");
  await page.goto("/setup/school");
  const rows = page.locator(".slot-row");
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0).getByText("Class 1")).toBeVisible();
  await expect(rows.nth(0).getByLabel("Start")).toHaveValue("09:00");
  await expect(rows.nth(4).getByText("Class 5")).toBeVisible();
  await expect(rows.nth(4).getByLabel("End")).toHaveValue("18:30");
  await expect(page.getByRole("button", { name: "Evening" })).toHaveCount(0);
  await page.getByRole("button", { name: "Add a class time" }).click();
  await expect(rows).toHaveCount(6);
  await expect(rows.nth(5).getByText("Class 6")).toBeVisible();
  await expect(rows.nth(5).getByLabel("Start")).toHaveValue("19:00");
  await expect(rows.nth(5).locator('input[name="slotEvening5"]')).toHaveValue("yes");
});

test("add a course asks for the title, not dates, times or duration", async ({ page }) => {
  await signIn(page, "nilar@example.test");
  await page.goto("/setup/courses/new");
  await expect(page.getByRole("heading", { name: "Add a course" })).toBeVisible();
  await expect(page.getByLabel("Title")).toBeVisible();
  await expect(page.getByLabel("Weeks")).toHaveCount(0);
  await expect(page.getByLabel("End date")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "09:00–10:30" })).toHaveCount(0);
});

test("Hill School sees only its own class times", async ({ page }) => {
  await signIn(page, "aung@example.test");
  await page.goto("/setup/school");
  await expect(page.getByText("Class 1")).toBeVisible();
  await expect(page.getByText("Class 4")).toBeVisible();
  await expect(page.getByText("Class 5")).toHaveCount(0);
  await expect(page.locator('input[type="time"][value="17:00"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Evening" })).toHaveCount(0);
});
