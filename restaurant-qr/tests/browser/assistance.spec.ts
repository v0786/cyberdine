import { expect, test } from "@playwright/test";

test("waiter assistance supports phone approval and direct in-person KDS", async ({
  browser,
}) => {
  const staff = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  staff.on("dialog", (d) => void d.accept());
  await staff.goto("/management");
  await staff.getByLabel("Email").fill("manager@example.test");
  await staff.getByLabel("Password").fill("test-password");
  await staff.getByRole("button", { name: "Sign in", exact: true }).click();
  await staff.getByRole("link", { name: "Admin", exact: true }).click();
  await staff.getByRole("button", { name: "Tables & QR" }).click();
  const table = staff.locator("section.panel").filter({
    has: staff.getByRole("heading", { name: "Table 09", exact: true }),
  });
  await table.getByRole("button", { name: "Generate QR", exact: true }).click();
  const menuPath = await table
    .getByRole("link", { name: "Open menu" })
    .getAttribute("href");
  await staff.getByRole("link", { name: "Management", exact: true }).click();
  await staff.getByRole("link", { name: /Table 09/ }).click();
  await staff.getByRole("button", { name: "Open table", exact: true }).click();
  const pin = (await staff.locator(".pin").innerText()).trim();
  await guest.goto(menuPath!);
  await guest
    .getByRole("dialog")
    .getByRole("button", { name: "Browse menu" })
    .click();
  await guest.getByRole("button", { name: "My orders", exact: true }).click();
  await guest.getByLabel("4-digit table PIN").fill(pin);
  await guest.getByRole("button", { name: "Confirm table access" }).click();
  await staff.getByText("Manual order", { exact: true }).first().click();
  const manual = staff.locator("details").filter({
    has: staff.locator("summary").getByText("Manual order", { exact: true }),
  });
  const dish = manual.locator("article").filter({
    has: staff.getByRole("heading", { name: "Paneer Tikka", exact: true }),
  });
  await dish.getByRole("button", { name: "Add", exact: true }).click();
  await staff
    .getByRole("dialog")
    .getByRole("button", { name: /Save ·/ })
    .click();
  const send = manual.getByRole("button", {
    name: "Manual order",
    exact: true,
  });
  await expect(send).toBeDisabled();
  await manual
    .getByLabel("Assistance reason (required)")
    .selectOption("needs_help");
  await send.click();
  await expect(manual.getByRole("status")).toContainText(
    "Waiting for guest approval",
  );
  const pending = staff.locator("article.order").filter({ hasText: "pending" });
  await expect(
    pending.getByRole("button", { name: "Approve and send to kitchen" }),
  ).toBeDisabled();
  await guest.getByRole("button", { name: "Confirm revised order" }).click();
  await pending
    .getByRole("checkbox", {
      name: "I confirmed this order with the diners in person",
      exact: true,
    })
    .check();
  await pending
    .getByRole("button", { name: "Approve and send to kitchen" })
    .click();
  await expect(
    staff.locator("article.order").getByText("approved", { exact: true }),
  ).toBeVisible();
  // A second order takes the in-person route. Reason alone must not enable submission.
  await dish.getByRole("button", { name: "Add", exact: true }).click();
  await staff
    .getByRole("dialog")
    .getByRole("button", { name: /Save ·/ })
    .click();
  await manual.getByLabel("Approval method").selectOption("in_person");
  await manual.getByLabel("Assistance reason (required)").selectOption("other");
  await manual.getByLabel(/Reason details/).fill("short");
  await manual.getByRole("checkbox").check();
  await expect(send).toBeDisabled();
  await manual
    .getByLabel(/Reason details/)
    .fill("Guest requested help reading today's specials");
  await expect(manual.getByRole("checkbox")).not.toBeChecked();
  await manual.getByRole("checkbox").check();
  await send.click();
  await expect(manual.getByRole("status")).toContainText("Sent to KDS");
  await expect(
    staff.locator("article.order").getByText("approved", { exact: true }),
  ).toHaveCount(2);
  expect(
    await staff.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await staff.getByRole("link", { name: "KDS", exact: true }).click();
  const tickets = staff
    .locator(".kot")
    .filter({ has: staff.getByRole("heading", { name: /Table 09/ }) });
  await expect(tickets).toHaveCount(2);
  await expect(tickets.first()).toContainText(
    "Guest needs help understanding the menu",
  );
  await staff.screenshot({
    path: "/tmp/cyberdine-assisted-kds.png",
    fullPage: true,
  });
  for (let i = 0; i < 2; i++) {
    await staff.getByRole("button", { name: "Mark preparing" }).first().click();
    await staff.getByRole("button", { name: "Mark ready" }).first().click();
    await staff.getByRole("button", { name: "Mark served" }).first().click();
  }
  await staff.getByRole("link", { name: "Management", exact: true }).click();
  await staff.getByRole("link", { name: "Bills", exact: true }).click();
  await staff.getByRole("button", { name: "Finalize bill" }).click();
  await staff.getByLabel("Payment received outside this app").check();
  await staff.getByRole("button", { name: "Record payment and close" }).click();
  await expect(staff.getByText("No open tables.")).toBeVisible();
  await staff.close();
  await guest.close();
});
