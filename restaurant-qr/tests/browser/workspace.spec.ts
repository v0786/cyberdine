import { expect, test } from "@playwright/test";

for (const width of [360, 768, 1440]) {
  test(`management and KDS fit ${width}px and preserve sign-in destination`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
    });
    const page = await context.newPage();
    await page.goto("/start");
    await page.getByRole("link", { name: /Open management/ }).click();
    await expect(page).toHaveURL(/login\?next=%2Fmanagement/);
    await page.getByLabel("Email").fill("manager@example.test");
    await page.getByLabel("Password").fill("test-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Restaurant management" }),
    ).toBeVisible();
    await expect(page.locator(".table-card")).toHaveCount(10);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    let floorRequests = 0;
    page.on("request", (req) => {
      if (
        req.url().endsWith("dining_staff") &&
        req.postDataJSON()?.action === "floor"
      )
        floorRequests++;
    });
    await page.getByRole("link", { name: "Admin", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Restaurant admin" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Management", exact: true }).click();
    await expect(page.locator(".table-card")).toHaveCount(10);
    expect(floorRequests).toBe(0);
    await page.getByRole("link", { name: "KDS", exact: true }).click();
    await expect(page).toHaveURL(/\/kds$/);
    await expect(
      page.getByRole("heading", { name: "Kitchen display" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/live-kds-${width}.png`,
      fullPage: true,
    });
    await context.setOffline(true);
    await expect(page.getByRole("alert")).toContainText("You’re offline");
    await context.setOffline(false);
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Kitchen sign in" }),
    ).toBeVisible();
    await context.close();
  });
}

test("kitchen role stays in KDS and guest entry has no staff navigation", async ({
  page,
}) => {
  await page.goto("/kds");
  await page.getByLabel("Email").fill("kitchen@example.test");
  await page.getByLabel("Password").fill("test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Kitchen display" }),
  ).toBeVisible();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/kds$/);
  await expect(
    page.getByRole("link", { name: "Admin", exact: true }),
  ).toHaveCount(0);
  await page.goto("/guest");
  await expect(
    page.getByRole("navigation", { name: "Staff navigation" }),
  ).toHaveCount(0);
  await page
    .getByLabel("Table menu link or code")
    .fill("https://untrusted.example/wrong");
  await page.getByRole("button", { name: "Open my menu" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "complete table menu link",
  );
});
