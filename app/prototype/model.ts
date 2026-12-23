import type { RecordDetails } from "./details";

export const actions = {
  inward: { name: "Stock receipt", title: "Stock inward", prefix: "RCV", verb: "Received" },
  assign: { name: "Asset assignment", title: "Assignments", prefix: "ASN", verb: "Assigned" },
  return: { name: "Asset return", title: "Returns", prefix: "RTN", verb: "Returned" },
  issue: { name: "Consumable issue", title: "Consumables", prefix: "ISS", verb: "Issued" },
  maintenance: { name: "Maintenance entry", title: "Maintenance", prefix: "MNT", verb: "Maintenance" },
} as const;

export type Action = keyof typeof actions;
export type Kind = "Fixed asset" | "Consumable";
export type Condition = "Good" | "Damaged" | "Under repair" | "Missing" | "Lost";
export type Photo = { id: string; file: File };
export type Category = { id: string; name: string };
export type Employee = { id: string; name: string; department: string; role: string; details?: RecordDetails };
export type Item = {
  id: string;
  name: string;
  categoryId: string;
  kind: Kind;
  serial: string;
  opening: number;
  minimum: number;
  location: string;
  details?: RecordDetails;
  photos: Photo[];
};
export type Entry = {
  id: string;
  action: Action;
  itemId: string;
  employeeId: string;
  assignmentId: string;
  quantity: number;
  date: string;
  condition: Condition;
  reference: string;
  notes: string;
  completed: boolean;
  completedAt?: string;
  details?: RecordDetails;
  photos: Photo[];
};
export type Workspace = { items: Item[]; entries: Entry[]; employees: Employee[]; categories: Category[] };
export type ItemInput = Omit<Item, "id">;
export type EntryInput = Omit<Entry, "id" | "completed" | "completedAt">;

export const conditions: Condition[] = ["Good", "Damaged", "Under repair", "Missing", "Lost"];
export const numberFormat = new Intl.NumberFormat("en");

export function dateKey(value = new Date()) {
  const year = String(value.getFullYear());
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return [year, month, day].join("-");
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" })
    .format(new Date(value + "T12:00:00"));
}

export function nextCode(prefix: string, records: { id: string }[]) {
  const start = prefix + "-";
  const highest = records.reduce((maximum, record) => {
    if (!record.id.startsWith(start)) return maximum;
    return Math.max(maximum, Number(record.id.slice(start.length)) || 0);
  }, 0);
  return start + String(highest + 1).padStart(3, "0");
}

export function openQuantity(assignment: Entry, entries: Entry[]) {
  return entries.reduce((quantity, entry) => {
    return entry.assignmentId === assignment.id && entry.action === "return" ? quantity - entry.quantity : quantity;
  }, assignment.quantity);
}

export function balances(item: Item, entries: Entry[]) {
  let available = item.opening;
  let assigned = 0;
  let damaged = 0;
  let repair = 0;

  for (const entry of entries) {
    if (entry.itemId !== item.id) continue;
    const quantity = entry.quantity;
    switch (entry.action) {
      case "inward":
        available += quantity;
        break;
      case "issue":
        available -= quantity;
        break;
      case "assign":
        available -= quantity;
        assigned += quantity;
        break;
      case "return":
        assigned -= quantity;
        if (entry.condition === "Good") available += quantity;
        if (entry.condition === "Damaged") damaged += quantity;
        if (entry.condition === "Under repair") repair += quantity;
        break;
      case "maintenance":
        if (!entry.completed) {
          available -= quantity;
          repair += quantity;
        }
        break;
    }
  }

  return { available, assigned, damaged, repair, total: available + assigned + damaged + repair };
}

export function addItem(workspace: Workspace, input: ItemInput, itemId?: string): Workspace {
  const original = workspace.items.find((item) => item.id === itemId);
  if (!input.name.trim() || !input.location.trim()) throw new Error("Enter an item name and storage location.");
  if (!workspace.categories.some((category) => category.id === input.categoryId)) throw new Error("Choose a category.");
  if (![input.opening, input.minimum].every((value) => Number.isSafeInteger(value) && value >= 0 && value <= 100000)) {
    throw new Error("Enter valid whole quantities between 0 and 100,000.");
  }

  const movements = original && workspace.entries.some((entry) => entry.itemId === original.id);
  if (movements && (original.kind !== input.kind || original.serial !== input.serial)) {
    throw new Error("Tracking type and serial number are locked once an item has movements.");
  }
  if (input.kind === "Fixed asset" && input.serial) {
    if (input.opening > 1 || input.minimum > 1) throw new Error("Serialized assets use quantities of 0 or 1.");
    if (workspace.items.some((item) => item.id !== itemId && item.serial.toLowerCase() === input.serial.toLowerCase())) {
      throw new Error("This serial number is already in use.");
    }
  }

  const item = {
    ...input,
    serial: input.kind === "Fixed asset" ? input.serial : "",
    id: original?.id ?? nextCode("ITM", workspace.items),
    opening: original?.opening ?? input.opening,
    photos: [...(original?.photos ?? []), ...input.photos],
  };
  if (item.photos.length > 5) throw new Error("An item can have up to five photos.");
  const items = original ? workspace.items.map((current) => current.id === item.id ? item : current) : [...workspace.items, item];
  return { ...workspace, items };
}

export function postEntry(workspace: Workspace, input: EntryInput): Workspace {
  const { action, quantity, date } = input;
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000) {
    throw new Error("Enter a whole quantity between 1 and 100,000.");
  }
  if (!date || !Number.isFinite(Date.parse(date))) throw new Error("Enter a valid entry date.");

  const assignment = workspace.entries.find((entry) => entry.id === input.assignmentId && entry.action === "assign");
  const itemId = action === "return" ? assignment?.itemId : input.itemId;
  const employeeId = action === "return" ? assignment?.employeeId ?? "" : input.employeeId;
  const item = workspace.items.find((record) => record.id === itemId);
  if (action === "return" && (!assignment || quantity > openQuantity(assignment, workspace.entries))) {
    throw new Error("Choose an open assignment and use its remaining quantity.");
  }
  if (action === "return" && assignment && date < assignment.date) {
    throw new Error("The return date must be on or after the assignment date.");
  }
  checkExpectedReturn(action, date, input.details);
  if (!item) throw new Error("Choose an inventory item.");
  if ((action === "assign" || action === "issue") && !workspace.employees.some((employee) => employee.id === employeeId)) {
    throw new Error("Choose an employee.");
  }
  if ((action === "assign" || action === "maintenance") && item.kind !== "Fixed asset") {
    throw new Error("Choose a fixed asset.");
  }
  if (action === "issue" && item.kind !== "Consumable") throw new Error("Choose a consumable item.");

  const stock = balances(item, workspace.entries);
  if ((action === "assign" || action === "issue" || action === "maintenance") && quantity > stock.available) {
    throw new Error("Only " + stock.available + " unit(s) are available.");
  }
  if (action === "inward" && item.serial && stock.total + quantity > 1) {
    throw new Error("Use a separate inventory item for each serialized unit.");
  }

  const entry: Entry = {
    ...input,
    id: nextCode(actions[action].prefix, workspace.entries),
    itemId: item.id,
    employeeId,
    completed: false,
  };
  return { ...workspace, entries: [...workspace.entries, entry] };
}

function checkExpectedReturn(action: Action, date: string, details?: RecordDetails) {
  const expectedReturn = details?.fields.expectedReturn;
  if (action === "assign" && expectedReturn && expectedReturn < date) {
    throw new Error("The expected return date must be on or after the assignment date.");
  }
}

export function editEntryDetails(
  workspace: Workspace,
  id: string,
  { details, reference, notes }: Pick<Entry, "details" | "reference" | "notes">,
): Workspace {
  const entry = workspace.entries.find((record) => record.id === id);
  if (!entry) throw new Error("This entry is unavailable.");
  checkExpectedReturn(entry.action, entry.date, details);
  return {
    ...workspace,
    entries: workspace.entries.map((record) => record.id === id ? {
      ...record,
      details,
      notes: notes.trim(),
      reference: record.action === "inward" ? reference.trim() : record.reference,
    } : record),
  };
}

export function attachPhotos<T extends { id: string; photos: Photo[] }>(records: T[], id: string, photos: Photo[]) {
  const record = records.find((item) => item.id === id);
  if (!record) throw new Error("This record is unavailable.");
  if (record.photos.length + photos.length > 5) throw new Error("A record can have up to five photos.");
  return records.map((item) => item.id === id ? { ...item, photos: [...item.photos, ...photos] } : item);
}

export function mostRecent(entries: Entry[]) {
  return [...entries].reverse().sort((left, right) => right.date.localeCompare(left.date));
}
