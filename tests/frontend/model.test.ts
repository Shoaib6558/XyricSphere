import assert from "node:assert/strict";
import { test } from "node:test";
import { archiveItem, attachPhotos, balances, dateKey, editEntryDetails, openQuantity, postEntry, postHandover, progressMaintenance, type EntryInput } from "../../frontend/app/prototype/model";
import { entryFields, readRecordDetails } from "../../frontend/app/prototype/details";
import { sampleWorkspace } from "../../frontend/app/prototype/seed";

function input(action: EntryInput["action"], overrides: Partial<EntryInput> = {}): EntryInput {
  return {
    action, date: dateKey(), itemId: "ITM-001", employeeId: "EMP-001",
    assignmentId: "", quantity: 1, condition: "Good", reference: "", notes: "", photos: [], ...overrides,
  };
}

test("a serialized asset cannot be assigned twice before it is returned", () => {
  const workspace = sampleWorkspace();
  assert.throws(() => postEntry(workspace, input("assign")), /Only 0 unit/);

  const returned = postEntry(workspace, input("return", { assignmentId: "ASN-001" }));
  const reassigned = postEntry(returned, input("assign"));
  assert.equal(reassigned.entries.at(-1)?.employeeId, "EMP-001");
  assert.equal(balances(reassigned.items[0], reassigned.entries).available, 0);
});

test("partial damaged returns reduce the assignment without increasing available stock", () => {
  const workspace = sampleWorkspace();
  const monitor = workspace.items[2];
  const assignment = workspace.entries.find((entry) => entry.id === "ASN-002")!;
  const before = balances(monitor, workspace.entries);
  const returned = postEntry(workspace, input("return", { assignmentId: assignment.id, quantity: 2, condition: "Damaged" }));
  assert.equal(openQuantity(assignment, returned.entries), 6);
  assert.deepEqual(balances(monitor, returned.entries), { ...before, assigned: before.assigned - 2, damaged: before.damaged + 2 });
  assert.throws(() => postEntry(returned, input("return", { assignmentId: assignment.id, quantity: 7 })), /remaining quantity/);
});

test("photos attached later do not post another stock movement", () => {
  const workspace = sampleWorkspace();
  const asset = workspace.items[6];
  const photo = { id: "test-photo", file: new File(["fixture"], "receipt.png", { type: "image/png" }) };
  const posted = postEntry(workspace, input("inward", { itemId: asset.id, quantity: 2, photos: [photo] }));
  const receipt = posted.entries.at(-1)!;
  const laterPhoto = { ...photo, id: "later-photo" };
  const updated = attachPhotos(posted.entries, receipt.id, [laterPhoto]);
  assert.equal(updated.length, posted.entries.length);
  assert.equal(updated.at(-1)?.photos.length, 2);
  assert.deepEqual(balances(asset, updated), balances(asset, posted.entries));
});

test("consumables cannot be issued above available stock", () => {
  const workspace = sampleWorkspace();
  assert.throws(() => postEntry(workspace, input("issue", { itemId: "ITM-007", quantity: 100000 })), /are available/);
});



test("editing supporting details preserves the original posting and its photos", () => {
  const workspace = sampleWorkspace();
  const photo = { id: "existing", file: new File(["fixture"], "invoice.png", { type: "image/png" }) };
  const posted = postEntry(workspace, input("inward", {
    itemId: "ITM-007", quantity: 7, notes: "Original note", photos: [photo],
  }));
  const receipt = posted.entries.at(-1)!;
  const originalBalance = balances(posted.items[6], posted.entries);
  const details = { fields: { invoice: "INV-100", supplier: "Test supplier" }, custom: [{ label: "Shelf", value: "B-20" }] };
  const requested = { details, reference: "PO-TEST", notes: "Updated note", quantity: 999, date: "1999-01-01" };
  const edited = editEntryDetails(posted, receipt.id, requested);
  assert.deepEqual(edited.entries.at(-1), { ...receipt, details, reference: "PO-TEST", notes: "Updated note" });
  assert.deepEqual(balances(edited.items[6], edited.entries), originalBalance);
  assert.equal(edited.entries.length, posted.entries.length);
});

test("custom details accept extra information and reject duplicate names", () => {
  const form = new FormData();
  form.set("detail-unitCost", "18.25");
  form.set("detail-currency", "pkr");
  form.append("customLabel", " Bin ");
  form.append("customValue", " F-02 ");
  assert.deepEqual(readRecordDetails(form, entryFields.inward), {
    fields: { unitCost: "18.25", currency: "PKR" },
    custom: [{ label: "Bin", value: "F-02" }],
  });
  form.append("customLabel", "bin");
  form.append("customValue", "B-10");
  assert.throws(() => readRecordDetails(form, entryFields.inward), /distinct name/);
});

test("returns and expected return dates cannot precede their assignment", () => {
  const workspace = sampleWorkspace();
  assert.throws(() => postEntry(workspace, input("return", { assignmentId: "ASN-001", date: "2000-01-01" })), /on or after/);
  assert.throws(() => editEntryDetails(workspace, "ASN-001", {
    notes: "", reference: "", details: { fields: { expectedReturn: "2000-01-01" }, custom: [] },
  }), /on or after/);
});



test("a multi-item handover either posts every line or leaves the workspace unchanged", () => {
  const source = sampleWorkspace();
  const draft = input("assign");
  assert.throws(() => postHandover(source, draft, [
    { itemId: "ITM-003", quantity: 1 }, { itemId: "ITM-001", quantity: 1 },
  ]), /Only 0 unit/);
  assert.equal(balances(source.items[2], source.entries).available, 10);
  const next = postHandover(source, draft, [{ itemId: "ITM-003", quantity: 1 }, { itemId: "ITM-005", quantity: 2 }]);
  const group = next.entries.slice(-2);
  assert.equal(group[0].handoverId, group[1].handoverId);
  assert.equal(balances(next.items[2], next.entries).available, 9);
});

test("a department issue uses its own recipient and decrements stock", () => {
  const source = sampleWorkspace();
  const request = input("issue", { itemId: "ITM-007", employeeId: "", department: "Administration", quantity: 2 });
  const next = postEntry(source, request);
  assert.equal(next.entries.at(-1)?.department, "Administration");
  assert.equal(next.entries.at(-1)?.employeeId, "");
  assert.equal(balances(next.items[6], next.entries).available, balances(source.items[6], source.entries).available - 2);
  assert.throws(() => postEntry(source, { ...request, employeeId: "EMP-001" }), /one employee or/);
});

test("repair-queue returns cannot be reserved twice and repaired units become available", () => {
  const source = postEntry(sampleWorkspace(), input("return", { assignmentId: "ASN-001", condition: "Under repair" }));
  const repair = input("maintenance", { employeeId: "", maintenanceSource: "Repair queue" });
  const working = postEntry(source, repair);
  const entry = working.entries.at(-1)!;
  assert.equal(balances(working.items[0], working.entries).repair, 1);
  assert.throws(() => postEntry(working, repair), /Only 0 unit/);
  const inspected = progressMaintenance(working, entry.id, "Under inspection");
  const finished = progressMaintenance(inspected, entry.id, "Repaired");
  assert.equal(balances(finished.items[0], finished.entries).available, 1);
  assert.equal(balances(finished.items[0], finished.entries).repair, 0);
});

test("archiving protects outstanding equipment and keeps archived codes and records", () => {
  const source = sampleWorkspace();
  assert.throws(() => archiveItem(source, "ITM-001", true), /Return assigned equipment/);
  const archived = archiveItem(source, "ITM-007", true);
  assert.equal(archived.items[6].id, "ITM-007");
  assert.throws(() => postEntry(archived, input("issue", { itemId: "ITM-007" })), /Restore this item/);
  assert.equal(archiveItem(archived, "ITM-007", false).items[6].archived, false);
});
