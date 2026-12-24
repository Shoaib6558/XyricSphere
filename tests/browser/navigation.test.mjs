import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const origin = process.env.XYRIC_TEST_ORIGIN ?? "http://127.0.0.1:3100";
let browser;

before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function openWorkspace(context, viewport) {
  const page = await browser.newPage({ viewport });
  context.after(() => page.close());
  page.setDefaultTimeout(8_000);
  const response = await page.goto(origin);
  assert.equal(response?.status(), 200);
  await page.getByRole("button", { name: "Search workspace" }).waitFor();
  return page;
}

test("category menus, keyboard expansion and browser persistence", async (context) => {
  const page = await openWorkspace(context, { width: 1440, height: 900 });
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  const categories = navigation.locator("summary").filter({ hasText: /^Categories$/ });
  const mainCategories = navigation.getByRole("button", { name: "Main Categories" });
  const subcategories = navigation.getByRole("button", { name: "Subcategories" });

  assert.equal(await mainCategories.isVisible(), false);
  await categories.press("Enter");
  await subcategories.waitFor();
  await mainCategories.click();
  const category = page.getByRole("region", { name: "Main category groups" }).locator("summary").filter({ hasText: "IT Equipment" });
  const children = page.getByRole("list", { name: "IT Equipment subcategories" });
  await category.press("Enter");
  await children.waitFor();
  await category.press("Enter");
  await children.waitFor({ state: "hidden" });
  await subcategories.click();
  await page.getByRole("region", { name: "Subcategory directory" }).waitFor();
  await mainCategories.click();

  await page.getByRole("button", { name: "Add main category" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("Phase 1 browser fixture");
  await dialog.getByRole("button", { name: "Save category" }).click();
  await page.getByText("Phase 1 browser fixture", { exact: true }).waitFor();
  await page.reload();
  await categories.click();
  await mainCategories.click();
  await page.getByText("Phase 1 browser fixture", { exact: true }).waitFor();
});

test("desktop reports take the full workspace and retain filters on return", async (context) => {
  const page = await openWorkspace(context, { width: 1440, height: 900 });
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await navigation.getByRole("button", { name: "Reports", exact: true }).click();
  const sidebar = page.getByRole("complementary", { name: "Report sidebar" });
  const search = sidebar.getByRole("searchbox", { name: "Find a report" });
  await search.waitFor();
  assert.equal(await search.evaluate((input) => input === document.activeElement), true);
  await search.fill("inventory value");
  await sidebar.getByRole("button", { name: "Inventory value and quantity", exact: true }).click();
  const main = page.getByRole("main", { name: "Inventory value and quantity" });
  await main.waitFor();
  await sidebar.waitFor({ state: "hidden" });
  await navigation.waitFor({ state: "hidden" });
  await page.waitForFunction(() => document.activeElement?.id === "workspace-main");
  assert.equal(Math.round((await main.boundingBox()).width), 1440);
  const heading = main.getByRole("heading", { name: "Inventory value and quantity", exact: true });
  const reportHeader = page.getByRole("banner");
  const headingBounds = await heading.boundingBox();
  const headerBounds = await reportHeader.boundingBox();
  assert.ok(headingBounds.y >= headerBounds.y + headerBounds.height, "The sticky header must not overlap the report title.");
  const date = page.getByLabel("As of date", { exact: true });
  await date.fill("2025-12-31");
  await page.getByText(/Stock as of/).waitFor();
  await page.getByLabel("Main category", { exact: true }).selectOption({ label: "IT Equipment" });
  const results = page.getByRole("searchbox", { name: "Search report results" });
  await results.fill("phase-1-no-matching-record");
  await page.getByText("No records match this report.", { exact: true }).waitFor();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV", exact: true }).click();
  assert.equal((await download).suggestedFilename(), "xyric-sphere-valuation.csv");

  await page.getByRole("button", { name: "Back to report list" }).click();
  await sidebar.getByRole("button", { name: "Inventory value and quantity", exact: true }).click();
  assert.equal(await date.inputValue(), "2025-12-31");
  assert.equal(await results.inputValue(), "phase-1-no-matching-record");
});

test("a narrow screen opens the report drawer and previews date-range reports", async (context) => {
  const page = await openWorkspace(context, { width: 390, height: 844 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("dialog", { name: "Navigate workspace" }).getByRole("button", { name: "Reports", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Report types" });
  await drawer.getByRole("button", { name: "Assignment and return history", exact: true }).click();
  await drawer.waitFor({ state: "hidden" });
  await page.getByRole("heading", { name: "Assignment and return history", exact: true }).waitFor();
  await page.getByLabel("From date", { exact: true }).fill("2025-01-01");
  await page.getByLabel("To date", { exact: true }).fill("2025-12-31");
  await page.getByLabel("Date range", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.getByRole("button", { name: "Back to report list" }).click();
  await drawer.waitFor();
  await page.keyboard.press("Escape");
  await drawer.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Browse reports" }).waitFor();
});

test("compact navigation and keyboard actions respect reduced motion", async (context) => {
  const page = await openWorkspace(context, { width: 1280, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("button", { name: "Subcategories" }).click();
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await nav.getByRole("button", { name: "Subcategories" }).waitFor();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog", { name: "Search workspace" });
  await search.getByRole("searchbox").fill("Receive stock");
  await search.getByRole("searchbox").press("ArrowDown");
  await page.keyboard.press("Enter");
  const receipt = page.getByRole("dialog", { name: "New stock receipt" });
  await receipt.getByLabel("Supplier name").waitFor();
  assert.equal(await receipt.evaluate((element) => getComputedStyle(element).animationName), "none");
  await receipt.getByRole("button", { name: "Cancel" }).click();
  await receipt.waitFor({ state: "hidden" });
  await page.keyboard.press("Control+k");
  await search.getByRole("searchbox").fill("Inventory");
  await page.keyboard.press("Escape");
  await search.waitFor({ state: "hidden" });
});
