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

test("the timetable shows a room week, closed days and Free links", async ({ page }) => {
  await signIn(page, "nilar@example.test");
  await page.goto("/timetable?week=2027-01-11&version=published");
  await expect(page.getByRole("heading", { name: "Room 1" })).toBeVisible();
  await expect(page.getByText("11 to 17 January")).toBeVisible();
  await expect(page.getByText("Architecture Drawing").first()).toBeVisible();
  await expect(page.getByText("Daw Hnin").first()).toBeVisible();
  await expect(page.getByText("Closed")).toBeVisible();
  await expect(page.getByText("Press any free space to find a teacher for it.")).toBeVisible();
  const free = page.locator(".timetable-week").getByRole("link", { name: "Free", exact: true }).first();
  await expect(free).toHaveAttribute("href", /\/find-free\?date=2027-01-1[124-7]&slot=/);
  await page.getByRole("link", { name: "Room 2" }).click();
  await expect(page.getByRole("heading", { name: "Room 2" })).toBeVisible();
  await expect(page).toHaveURL(/room=/);
  await expect(page).toHaveURL(/week=2027-01-11/);
  await expect(page).toHaveURL(/version=published/);
});

test("Find free lists classes, teachers and rooms", async ({ page }) => {
  await signIn(page, "nilar@example.test");
  await page.goto("/find-free?week=2026-12-28&version=published&date=2026-12-28");
  await expect(page.getByRole("heading", { name: "Who is free?" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Which class?" }).getByRole("option", { name: "AD-A · Architecture Drawing" })).toHaveCount(1);
  await expect(page.getByRole("combobox", { name: "Which class?" }).getByRole("option", { name: "SW-OPEN · Software" })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Free teachers" })).toBeVisible();
  await expect(page.getByText("Daw Hnin")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Free rooms" })).toBeVisible();
  await expect(page.getByText("Room 1")).toBeVisible();
  await expect(page.getByRole("link", { name: "Start again" })).toHaveClass(/choice-button/);
});

test("Hill School Find free does not list New Vision classes", async ({ page }) => {
  await signIn(page, "aung@example.test");
  await page.goto("/find-free?week=2027-01-11&version=published");
  await expect(page.getByRole("heading", { name: "Who is free?" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Which class?" }).getByRole("option", { name: "HILL-A · Hill Drawing" })).toHaveCount(1);
  await expect(page.getByRole("combobox", { name: "Which class?" }).getByRole("option", { name: "AD-A · Architecture Drawing" })).toHaveCount(0);
});

test("Hill School sees its own rooms and times", async ({ page }) => {
  await signIn(page, "aung@example.test");
  await page.goto("/timetable?week=2027-01-11&version=published");
  await expect(page.getByRole("heading", { name: "Hill Room 1" })).toBeVisible();
  await expect(page.locator(".timetable-week").getByText("09:00–10:00")).toBeVisible();
  await expect(page.getByRole("link", { name: "Hill Room 1" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Room 1", exact: true })).toHaveCount(0);
});

test("cancelling a draft class frees its place", async ({ page }) => {
  await signIn(page, "nilar@example.test");
  await page.goto("/timetable?week=2027-01-11&version=published");
  await page.getByRole("button", { name: "Draft", exact: true }).or(page.getByRole("link", { name: "Draft", exact: true })).click();
  await expect(page).toHaveURL(/version=draft/, { timeout: 15000 });
  await expect(page.getByRole("link", { name: "Draft", exact: true })).toHaveClass(/choice-button-selected/);
  await expect(page.locator(".timetable-draft-word")).toHaveCount(0);
  const mondayClass = page.locator(".timetable-week .timetable-row").first().locator(".timetable-col").first().getByRole("link");
  await expect(mondayClass).toContainText("Architecture Drawing");
  await mondayClass.click();
  await expect(page.getByRole("link", { name: "Move this class" })).toBeVisible();
  await page.getByRole("link", { name: "Cancel this class" }).click();
  await expect(page.getByText(/Cancel this class on/)).toBeVisible();
  await page.getByRole("button", { name: "Yes, cancel this class" }).click();
  await expect(
    page.locator(".timetable-week .timetable-row").first().locator(".timetable-col").first().getByRole("link", { name: "Free" }),
  ).toBeVisible();
});
