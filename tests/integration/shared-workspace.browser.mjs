import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";

test("a shared workspace administrator configures the organization and a viewer receives the updated permissions", { timeout: 60_000 }, async (context) => {
  const { XYRIC_TEST_ORIGIN: origin, XYRIC_TEST_ADMIN_EMAIL: admin, XYRIC_TEST_VIEWER_EMAIL: viewer, XYRIC_TEST_PASSWORD: password } = process.env;
  assert.ok(origin && admin && viewer && password, "Provide the dedicated Phase 2 browser fixture settings.");
  const browser = await chromium.launch();
  context.after(() => browser.close());

  async function signIn(email, viewport) {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(8_000);
    await page.goto(new URL("/shared-workspace", origin).href);
    await page.getByLabel("Work email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("button", { name: "Sign out" }).waitFor();
    return page;
  }

  const page = await signIn(admin, { width: 1440, height: 920 });
  await page.getByText("Organization setup", { exact: true }).click();
  const profile = page.getByRole("form", { name: "Organization profile" });
  await profile.getByLabel("Organization name").fill("Phase 2 Browser Organization");
  await profile.getByRole("button", { name: "Save organization" }).click();
  await page.getByText("Organization name saved.").waitFor();

  const branch = page.getByRole("form", { name: "Add branch" });
  await branch.getByLabel("Branch name").fill("Head Office");
  await branch.getByRole("button", { name: "Add branch" }).click();
  await page.getByText("Branch added.").waitFor();
  const location = page.getByRole("form", { name: "Add location" });
  await location.getByLabel("Location name").fill("Equipment room");
  await location.getByLabel("Branch", { exact: true }).selectOption({ label: "Head Office" });
  await location.getByRole("button", { name: "Add location" }).click();
  await page.getByText("Location added.").waitFor();
  await page.getByText("Equipment room", { exact: true }).waitFor();

  await page.getByText("Role permissions", { exact: true }).click();
  const permissions = page.getByRole("form", { name: "Role permissions" });
  await permissions.getByLabel("Configure role").selectOption("viewer");
  await permissions.getByRole("checkbox", { name: "View inventory, valuations and attachments" }).uncheck();
  await permissions.getByRole("button", { name: "Save permissions" }).click();
  await page.getByText("Role permissions saved.").waitFor();

  const phone = await signIn(viewer, { width: 390, height: 844 });
  assert.equal(await phone.getByRole("heading", { name: "Catalogue", exact: true }).count(), 0);
  await phone.getByText("Organization setup", { exact: true }).click();
  await phone.getByText("Equipment room", { exact: true }).waitFor();
  assert.equal(await phone.getByRole("button", { name: "Add branch" }).count(), 0);
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
  await phone.getByRole("button", { name: "Sign out" }).click();
  await phone.getByRole("button", { name: "Sign in", exact: true }).waitFor();
});
