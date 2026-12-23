import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesCategory, createCategory } from "../../frontend/app/prototype/categories";
import { sampleWorkspace } from "../../frontend/app/prototype/seed";
import { valueReportData } from "../../frontend/app/prototype/valuation-reports";
import { inventoryValuation, referenceCost, valueSummary } from "../../frontend/app/prototype/valuation";
import { importInventory } from "../../frontend/app/prototype/workbooks";
import type { Entry } from "../../frontend/app/prototype/model";

const filters = { from: "", to: "", employee: "", department: "", category: "", subcategory: "", item: "", kind: "", currency: "" };

test("a main category includes its children and nested subcategories are rejected", () => {
  const workspace = sampleWorkspace();
  const root = workspace.categories.find((category) => category.name === "IT Equipment")!;
  const monitor = workspace.categories.find((category) => category.name === "Monitors")!;
  assert.equal(matchesCategory(workspace.categories, monitor.id, root.id, ""), true);
  assert.equal(matchesCategory(workspace.categories, monitor.id, root.id, monitor.id), true);
  assert.equal(matchesCategory(workspace.categories, root.id, root.id, monitor.id), false);
  assert.throws(() => createCategory(workspace, "Screens", monitor.id), /main category/);
  assert.throws(() => createCategory(workspace, "monitors", root.id), /already exists/);
});

test("the latest complete receipt wins by date and missing currency is not treated as zero", () => {
  const workspace = sampleWorkspace();
  const item = workspace.items[0];
  const example = workspace.entries[0];
  const receipt = (date: string, unitCost: string, currency?: string): Entry => ({
    ...example, action: "inward", itemId: item.id, date,
    details: { fields: { unitCost, ...(currency ? { currency } : {}) }, custom: [] },
  });
  const posted = [receipt("2026-04-02", "3.25", "USD"), receipt("2026-01-01", "199.00", "PKR"), receipt("2026-06-01", "100.00")];
  assert.deepEqual(referenceCost(item, posted), { minor: 325n, currency: "USD", source: "Receipt" });
  assert.deepEqual(referenceCost(item, [receipt("2026-01-01", "0.00", "USD")]), { minor: 0n, currency: "USD", source: "Receipt" });
  assert.equal(referenceCost({ ...item, details: undefined }, [receipt("2026-01-01", "100.00")]), undefined);
});

test("stock valuation keeps currencies separate and values assets while they are assigned", () => {
  const workspace = sampleWorkspace();
  const [first, second, third] = workspace.items;
  const values = inventoryValuation({
    ...workspace,
    items: [first, { ...second, details: { fields: { purchasePrice: "104.50", currency: "USD" }, custom: [] } }, { ...third, details: undefined }],
  });
  const summary = valueSummary(values);
  assert.equal(values[0].stock.assigned, 1);
  assert.equal(values[0].stock.total, 1);
  assert.equal(summary.totals.get("USD")?.total, 10450n);
  assert.equal(summary.totals.get("PKR")?.total, 18500000n);
  assert.equal(summary.unpricedUnits, 18);
});

test("employee valuation applies main and subcategory filters to outstanding quantities", () => {
  const workspace = sampleWorkspace();
  const employee = workspace.employees[5];
  const { categoryId } = workspace.items[2];
  const parent = workspace.categories.find((category) => category.id === categoryId)?.parentId;
  const result = valueReportData(workspace, "employeeValue", { ...filters, employee: employee.id, category: parent ?? "", subcategory: categoryId });
  assert.equal(result.rows.length, 1);
  assert.equal(result.summary.units, 8);
  assert.equal(result.summary.values.get("PKR"), 28400000n);
});

test("inventory spreadsheets accept existing templates and scoped subcategory imports", () => {
  const workspace = sampleWorkspace();
  const original = importInventory(workspace, [["Legacy pen", "Stationery", "Consumable", 10, 1, "Store", "", ""]]);
  const added = importInventory(original, [["Blue pen", "Stationery", "Consumable", 3, 1, "Store", "", "TEST", "Writing supplies", "20.50", "pkr"]]);
  assert.equal(original.items.at(-1)?.categoryId, workspace.categories.find((category) => category.name === "Stationery")?.id);
  assert.equal(added.items.at(-1)?.categoryId, workspace.categories.find((category) => category.name === "Writing supplies")?.id);
  assert.equal(added.items.at(-1)?.details?.fields.currency, "PKR");
});
