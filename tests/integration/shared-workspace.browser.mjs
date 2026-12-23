import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";

test("the shared workspace supports organization and employee setup and enforces viewer permissions", { timeout: 60_000 }, async (context) => {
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
  const organizationForm = page.getByRole("form", { name: "Organization profile" });
  await organizationForm.getByLabel("Organization name").fill("Phase 2 Browser Organization");
  await organizationForm.getByRole("button", { name: "Save organization" }).click();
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

  await page.getByRole("button", { name: "Employees", exact: true }).click();
  const employees = page.getByRole("region", { name: "Employee directory" });
  await employees.getByRole("button", { name: "Departments", exact: true }).click();
  await employees.getByLabel("Department name").fill("Operations");
  await employees.getByRole("button", { name: "Add department", exact: true }).click();
  await employees.getByText("Operations", { exact: true }).waitFor();
  await employees.getByRole("button", { name: "Designations", exact: true }).click();
  await employees.getByLabel("Designation name").fill("Coordinator");
  await employees.getByRole("button", { name: "Add designation", exact: true }).click();
  await employees.getByText("Coordinator", { exact: true }).waitFor();
  await employees.getByRole("button", { name: "Directory", exact: true }).click();
  await employees.getByRole("button", { name: "Add employee", exact: true }).click();
  const createEmployee = page.getByRole("dialog", { name: "Add employee" });
  await createEmployee.getByLabel("Full name").fill("Taylor Browser Employee");
  await createEmployee.getByLabel("Department", { exact: true }).selectOption({ label: "Operations" });
  await createEmployee.getByLabel("Designation", { exact: true }).selectOption({ label: "Coordinator" });
  await createEmployee.getByLabel("Joining date").fill("2025-01-15");
  await createEmployee.getByLabel("Work email").fill("taylor@example.test");
  await createEmployee.getByLabel("Office location").selectOption({ label: "Head Office / Equipment room" });
  await createEmployee.getByRole("button", { name: "Save employee" }).click();
  const profile = page.getByRole("dialog", { name: "Taylor Browser Employee" });
  await profile.getByText("EMP-001", { exact: true }).waitFor();
  await profile.getByText("Profile created", { exact: true }).waitFor();
  await profile.getByRole("button", { name: "Edit employee" }).click();
  await profile.getByLabel("Employment status").selectOption("on_leave");
  await profile.getByRole("button", { name: "Save employee" }).click();
  await profile.getByText("Profile updated", { exact: true }).waitFor();
  await profile.getByRole("button", { name: "Archive employee" }).click();
  await profile.getByText("Employee archived.").waitFor();
  await profile.getByRole("button", { name: "Close dialog" }).click();
  await employees.getByLabel("Directory view").selectOption("true");
  await employees.getByRole("button", { name: "Taylor Browser Employee" }).click();
  await profile.getByRole("button", { name: "Restore employee" }).click();
  await profile.getByText("Employee restored.").waitFor();
  await profile.getByRole("button", { name: "Close dialog" }).click();
  await employees.getByLabel("Directory view").selectOption("false");
  await employees.getByRole("searchbox", { name: "Search employees" }).fill("EMP-001");
  await employees.getByRole("button", { name: "Search", exact: true }).click();
  await employees.getByRole("button", { name: "Taylor Browser Employee" }).waitFor();

  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await employees.getByRole("button", { name: "Taylor Browser Employee" }).click();
  await profile.getByText("Employment history", { exact: true }).waitFor();
  const dialogWidth = (await profile.boundingBox()).width;
  assert.ok(dialogWidth >= 300 && dialogWidth <= 390, "The employee profile fits the mobile viewport.");
  await profile.getByRole("button", { name: "Close dialog" }).click();
  await page.setViewportSize({ width: 1440, height: 920 });

  await page.getByText("Role permissions", { exact: true }).click();
  const permissions = page.getByRole("form", { name: "Role permissions" });
  await permissions.getByLabel("Configure role").selectOption("viewer");
  await permissions.getByRole("checkbox", { name: "View inventory, valuations and attachments" }).uncheck();
  await permissions.getByRole("button", { name: "Save permissions" }).click();
  await page.getByText("Role permissions saved.").waitFor();

  const phone = await signIn(viewer, { width: 390, height: 844 });
  assert.equal(await phone.getByRole("heading", { name: "Catalogue", exact: true }).count(), 0);
  assert.equal(await phone.getByRole("button", { name: "Employees", exact: true }).count(), 0);
  await phone.getByText("Organization setup", { exact: true }).click();
  await phone.getByText("Equipment room", { exact: true }).waitFor();
  assert.equal(await phone.getByRole("button", { name: "Add branch" }).count(), 0);
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
  await phone.getByRole("button", { name: "Sign out" }).click();
  await phone.getByRole("button", { name: "Sign in", exact: true }).waitFor();
});
