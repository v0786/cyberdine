import { expect, test } from "@playwright/test";

test("admin confirms new staff once and staff can use their ID", async ({
  browser,
}) => {
  const admin = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  const staff = await browser.newPage();
  let logins = 0;
  admin.on("request", (r) => {
    if (r.url().includes("/auth/v1/token")) logins++;
  });
  await admin.goto("/management");
  await admin.getByLabel("Email").fill("manager@example.test");
  await admin.getByLabel("Password").fill("test-password");
  await admin.getByRole("button", { name: "Sign in", exact: true }).click();
  await admin.getByRole("link", { name: "Admin", exact: true }).click();
  await admin.getByRole("button", { name: "Staff", exact: true }).click();
  await admin.getByLabel("Staff name").fill("Test Kitchen Staff");
  await admin
    .getByLabel("Role")
    .first()
    .selectOption("kitchen");
  await admin.getByRole("button", { name: "Review staff" }).click();
  const review = admin.getByRole("dialog", { name: "Confirm new staff" });
  await expect(review).toContainText("Test Kitchen Staff");
  await review.getByRole("button", { name: "Confirm and add staff" }).click();
  const ready = admin.getByRole("dialog", { name: "Staff login ready" });
  const id = await ready.getByLabel("Staff ID", { exact: true }).inputValue();
  const password = await ready
    .getByLabel("Password", { exact: true })
    .inputValue();
  await ready.getByRole("button", { name: "Done", exact: true }).click();
  await expect(
    admin.getByRole("heading", { name: "Test Kitchen Staff" }),
  ).toBeVisible();
  expect(logins).toBe(1);
  await staff.goto("/kds");
  await staff.getByLabel("Email").fill(id);
  await staff.getByLabel("Password").fill(password);
  await staff.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    staff.getByRole("heading", { name: "Kitchen display" }),
  ).toBeVisible();
  await staff.goto("/admin");
  await expect(staff).toHaveURL(/\/kds$/);
  expect(
    await admin.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await admin.close();
  await staff.close();
});

test("company registration saves branches without activating unpaid access", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/register");
  await page
    .getByRole("button", { name: "Already have an account? Sign in" })
    .click();
  await page.getByLabel("Account email").fill("manager@example.test");
  await page.getByLabel("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByLabel("Register as").selectOption("company");
  await page.getByLabel("Company name (required)").fill("Test Company");
  await page.getByLabel("Company owner name").fill("Test Owner");
  await page.getByLabel("Business email").fill("owner@example.test");
  await page.getByLabel("Mobile number", { exact: true }).fill("9876543210");
  for (let i = 1; i <= 2; i++) {
    if (i === 2)
      await page.getByRole("button", { name: "Add another branch" }).click();
    await page
      .getByLabel(`Restaurant name · branch ${i}`)
      .fill(`Test Restaurant ${i}`);
    await page
      .getByLabel(`Full address · branch ${i}`)
      .fill("123 Example Street");
    await page.getByLabel(`City · branch ${i}`).fill("Mumbai");
    await page.getByLabel(`State · branch ${i}`).fill("Maharashtra");
    await page.getByLabel(`PIN code · branch ${i}`).fill("400001");
  }
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Review registration" }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "No charge will be made now",
  );
  await page
    .getByRole("button", { name: "Confirm and save registration" })
    .click();
  await expect(
    page.getByText("Awaiting payment · not activated", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Monthly payment not available yet" }),
  ).toBeDisabled();
  await page.reload();
  await expect(
    page.getByText("Test Company · 2 branches", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
