import { expect, test } from "@playwright/test";

test("three screens share orders, kitchen status and availability", async ({
  page,
}) => {
  await page.goto("/demo/menu");
  await page
    .getByRole("button", { name: "Add Smoky Paneer Tikka", exact: true })
    .click();
  await page.getByLabel("Kitchen notes").fill("No chilli please");
  await page.getByRole("button", { name: "Send order to kitchen" }).click();
  await expect(page.getByRole("status")).toContainText("Order sent to KDS");
  await page.getByRole("link", { name: /KDS/ }).click();
  const ticket = page.locator(".dine-ticket");
  await expect(ticket).toContainText("No chilli please");
  await ticket.getByRole("button", { name: "Start preparing" }).click();
  await ticket.getByRole("button", { name: "Mark ready" }).click();
  await ticket.getByRole("button", { name: "Mark served" }).click();
  await expect(ticket).toHaveCount(0);
  await page.getByRole("link", { name: /Management/ }).click();
  await expect(page.locator("tbody tr")).toContainText("Served");
  await expect(page.locator("tbody tr")).toContainText("₹280");
  await page
    .getByRole("switch", { name: "Smoky Paneer Tikka availability" })
    .click();
  await page.reload();
  await expect(
    page.getByRole("switch", { name: "Smoky Paneer Tikka availability" }),
  ).toHaveAttribute("aria-checked", "false");
  await page.getByRole("link", { name: "▦ Menu" }).click();
  await expect(
    page.getByRole("button", { name: "Add Smoky Paneer Tikka", exact: true }),
  ).toBeDisabled();
});

test("mobile menu search, empty state and cart quantities", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo/menu");
  await page.getByLabel("Search the menu").fill("not-a-dish");
  await expect(page.getByText("No dishes match your search.")).toBeVisible();
  await page.getByLabel("Search the menu").fill("naan");
  await page
    .getByRole("button", { name: "Add Garlic Naan", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Add one Garlic Naan", exact: true })
    .click();
  await expect(page.locator(".dine-total")).toContainText("₹140");
  await page.getByRole("button", { name: "Remove one Garlic Naan" }).click();
  await expect(page.locator(".dine-total")).toContainText("₹70");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("link", { name: /KDS/ }).click();
  await expect(
    page.getByRole("heading", { name: "Every ticket. In sync." }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/kds-mobile.png",
    fullPage: true,
  });
});
