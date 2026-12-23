import assert from "node:assert/strict";
import { test } from "node:test";
import { sampleWorkspace } from "../../frontend/app/prototype/seed";
import { matchesQuery, searchWorkspace } from "../../frontend/app/prototype/search";
import { valueReportData } from "../../frontend/app/prototype/valuation-reports";

const filters = { from: "", to: "", employee: "", department: "", category: "", subcategory: "", item: "", kind: "", currency: "" };

test("search matches words across record fields without requiring exact casing or accents", () => {
  assert.equal(matchesQuery("  sara ADMIN ", "Sára Ali", "Administration"), true);
  assert.equal(matchesQuery("sara sales", "Sára Ali", "Administration"), false);
  assert.equal(matchesQuery("", "Inventory"), true);
});

test("workspace search returns actionable record and report links", () => {
  const sample = sampleWorkspace();
  assert.deepEqual(searchWorkspace(sample, ""), []);
  const people = searchWorkspace(sample, "EMP-001");
  assert.ok(people.some((group) => group.results.some((result) => result.target.type === "employee" && result.target.id === "EMP-001")));
  const inventory = searchWorkspace(sample, "dell it equipment");
  assert.ok(inventory.some((group) => group.results.some((result) => result.target.type === "item" && result.target.id === "ITM-001")));
  const report = searchWorkspace(sample, "employee inventory value");
  assert.deepEqual(report[0]?.results[0]?.target, { type: "report", id: "employeeValue" });
});

test("valuation reports recalculate exported rows and totals when searched", () => {
  const workspace = sampleWorkspace();
  const full = valueReportData(workspace, "valuation", filters);
  const filtered = valueReportData(workspace, "valuation", filters, "latitude ITM-001");
  assert.equal(filtered.rows.length, 1);
  assert.equal(filtered.summary.units, 1);
  assert.equal(filtered.summary.values.get("PKR"), 18500000n);
  assert.ok(full.summary.units > filtered.summary.units);
});
