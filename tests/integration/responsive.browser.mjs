import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const evidence = process.env.XYRIC_UI_EVIDENCE;
const sizes = [[1600, 1000], [1366, 768], [1024, 768], [820, 1024], [390, 844]];
const pages = [
  ["Dashboard", "Workspace totals"], ["Inventory", "Catalogue"], ["Main Categories", "Category hierarchy"],
  ["Subcategories", "Category hierarchy"], ["Employees", "Employee directory"], ["Suppliers", "Procurement"],
  ["Asset register", "Individual assets"], ["Stock Inward", "Post stock movement"], ["Assignments", "Equipment handovers"],
  ["Returns", "Equipment handovers"], ["Consumables", "Post stock movement"], ["Maintenance", "Individual assets"],
  ["Procurement", "Procurement"], ["Master data", "Master data directory"], ["Settings", "Organization setup"],
];
const settings = ["Departments", "Designations", "User accounts", "Role permissions", "Server audit history"];

export async function checkResponsiveWorkspace(page) {
  if (evidence) await mkdir(evidence, { recursive: true });
  const original = page.viewportSize();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const button = (root, name) => root.getByRole("button", { name, exact: true });
  const main = page.getByRole("navigation", { name: "Main navigation" });
  const sidebar = page.getByRole("navigation", { name: "Settings sections" });
  const failures = [];
  async function inspect(name, width) {
    await page.evaluate(() => document.fonts.ready);
    const size = await page.evaluate(() => document.documentElement.scrollWidth);
    if (size > width) failures.push(name + " " + width + "px → " + size + "px");
    if (evidence && ((width === 1600 && ["Dashboard", "Inventory", "Master data", "Settings", "Employees", "Reports", "Stock Inward", "Notifications"].includes(name))
      || (width === 390 && ["Dashboard", "Inventory", "Settings", "Navigation"].includes(name)))) {
      await page.screenshot({ path: join(evidence, name.toLowerCase().replaceAll(" ", "-") + "-" + width + ".jpg"),
        quality: 90, fullPage: name !== "Notifications" && name !== "Navigation" });
    }
  }

  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const mobile = width < 1024;
    if (await page.getByRole("dialog", { name: "Report types" }).isVisible()) await page.keyboard.press("Escape");
    async function choose(name) {
      if (mobile) await button(page, "Open navigation").click();
      if (name === "Main Categories" || name === "Subcategories") {
        if (!await button(main, name).isVisible()) await main.locator("summary").filter({ hasText: /^Categories$/ }).click();
      }
      await button(main, name).click();
    }
    for (const [name, marker] of pages) {
      await choose(name);
      const content = page.getByRole("main");
      await content.getByRole("region", { name: marker, exact: true }).or(content.getByRole("form", { name: marker, exact: true }))
        .or(content.getByRole("heading", { name: marker, exact: true })).first().waitFor();
      if (name === "Dashboard") {
        await page.getByRole("region", { name: "Workspace totals" }).getByRole("button", { name: /Inventory items/ }).locator("strong").filter({ hasText: /\d/ }).waitFor();
        await inspect(name, width);
        await page.getByRole("button", { name: /Notifications,/ }).click();
        await page.getByRole("dialog", { name: "Notifications" }).waitFor();
        await button(page, "Refresh").waitFor();
        await page.getByText("Checking for alerts…").waitFor({ state: "hidden" });
        await inspect("Notifications", width);
        await page.keyboard.press("Escape");
        if (mobile) {
          await button(page, "Open navigation").click();
          await inspect("Navigation", width);
          await page.keyboard.press("Escape");
        }
      } else await inspect(name, width);
    }
    for (const name of settings) {
      if (mobile) await page.getByRole("button", { name: /Change settings section/ }).click();
      await button(sidebar, name).click();
      await page.getByRole("heading", { name, exact: true, level: 1 }).waitFor();
      await inspect(name, width);
    }
    await choose("Reports");
    const types = page.getByRole("navigation", { name: "Report types" });
    await types.getByRole("button").first().waitFor();
    if (mobile) await page.keyboard.press("Escape");
    await inspect("Reports", width);
    if (mobile) await button(page, "Show report list").click();
    await types.getByRole("button").first().waitFor();
    const reports = await types.getByRole("button").allTextContents();
    assert.equal(reports.length, 19);
    for (const name of reports) {
      await button(types, name).click();
      await page.getByRole("heading", { name, exact: true }).waitFor();
      await page.getByLabel("Report totals").waitFor();
      await inspect(name, width);
      await button(page, "Back to report list").click();
    }
    if (mobile) await page.keyboard.press("Escape");
    console.log("Checked", width, "px", failures);
  }
  await button(page, "Open navigation").click();
  await button(main, "Stock Inward").click();
  const reference = page.getByLabel("Reference", { exact: true });
  await reference.fill("Unposted receipt");
  await button(page, "Open navigation").click();
  page.once("dialog", (dialog) => dialog.dismiss());
  await button(main, "Dashboard").click();
  assert.equal(await reference.inputValue(), "Unposted receipt");
  if (!await main.isVisible()) await button(page, "Open navigation").click();
  page.once("dialog", (dialog) => dialog.accept());
  await button(main, "Dashboard").click();
  await page.getByRole("region", { name: "Workspace totals" }).waitFor();
  await page.setViewportSize(original);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  assert.deepEqual(errors, []);
  assert.deepEqual(failures, []);
}
