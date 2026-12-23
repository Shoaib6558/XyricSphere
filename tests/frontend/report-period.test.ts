import assert from "node:assert/strict";
import { test } from "node:test";
import { balances, openQuantity, type Entry } from "../../frontend/app/prototype/model";
import { reportDatePresets, reportWorkspaceThrough } from "../../frontend/app/prototype/report-period";
import { sampleWorkspace } from "../../frontend/app/prototype/seed";
import { moneyLabel, referenceCost, reportAmount } from "../../frontend/app/prototype/valuation";

test("stock report snapshots use the selected date for costs and stock movements", () => {
  const fixture = sampleWorkspace();
  const item = fixture.items.find((record) => record.opening === 56)!;
  const template = fixture.entries[0];
  const first = { ...template, id: "RCV-101", itemId: item.id, action: "inward", date: "2025-01-02", quantity: 5,
    details: { fields: { unitCost: "12.00", currency: "PKR" }, custom: [] } } satisfies Entry;
  const future = { ...first, id: "RCV-102", date: "2025-02-02", quantity: 10,
    details: { fields: { unitCost: "20.00", currency: "PKR" }, custom: [] } } satisfies Entry;
  const workspace = { ...fixture, entries: [first, future] };
  const snapshot = reportWorkspaceThrough(workspace, "2025-01-31");
  assert.equal(balances(item, snapshot.entries).available, item.opening + 5);
  assert.equal(referenceCost(item, snapshot.entries)?.minor, 1200n);
  assert.equal(workspace.entries.length, 2);
  assert.equal(reportWorkspaceThrough(workspace, ""), workspace);
});

test("outstanding stock and maintenance reflect their status at the report cutoff", () => {
  const workspace = sampleWorkspace();
  const item = workspace.items[0];
  const template = workspace.entries[0];
  const assignment = { ...template, action: "assign", id: "ASN-100", itemId: item.id, date: "2025-03-01", quantity: 1 } satisfies Entry;
  const returned = { ...template, action: "return", id: "RTN-100", itemId: item.id, assignmentId: assignment.id, date: "2025-04-01", quantity: 1 } satisfies Entry;
  const maintenance = { ...template, action: "maintenance", id: "MNT-100", itemId: item.id, date: "2025-04-05",
    quantity: 1, completed: true, completedAt: "2025-04-20", maintenanceStage: "Repaired" } satisfies Entry;
  const records = { ...workspace, entries: [assignment, returned, maintenance] };
  assert.equal(openQuantity(assignment, reportWorkspaceThrough(records, "2025-03-31").entries), 1);
  const duringRepair = reportWorkspaceThrough(records, "2025-04-10");
  assert.equal(openQuantity(assignment, duringRepair.entries), 0);
  assert.equal(balances(item, duringRepair.entries).repair, 1);
  assert.equal(balances(item, reportWorkspaceThrough(records, "2025-04-20").entries).repair, 0);
  assert.equal(maintenance.completed, true);
});

test("date shortcuts use inclusive local dates and negative values render consistently", () => {
  assert.deepEqual(reportDatePresets(new Date(2025, 2, 2, 12)), [
    { name: "Today", from: "2025-03-02", to: "2025-03-02" },
    { name: "Last 7 days", from: "2025-02-24", to: "2025-03-02" },
    { name: "This month", from: "2025-03-01", to: "2025-03-02" },
  ]);
  assert.equal(moneyLabel(-105n, "PKR"), "PKR -1.05");
  assert.equal(reportAmount(-105n), -1.05);
});
