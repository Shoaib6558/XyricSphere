import assert from "node:assert/strict";
import { test } from "node:test";
import { attachPhotos, balances, dateKey, openQuantity, postEntry, type EntryInput } from "../model";
import { sampleWorkspace } from "../seed";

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
