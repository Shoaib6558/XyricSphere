import { addStartingSubcategories, categoryPath } from "./categories";
import { dateKey, type Condition, type Employee, type Entry, type Item, type Workspace } from "./model";

export function sampleWorkspace(): Workspace {
  const roots = [
    { id: "CAT-001", name: "IT Equipment" },
    { id: "CAT-002", name: "Office Equipment" },
    { id: "CAT-003", name: "Stationery" },
    { id: "CAT-004", name: "Employee Accessories" },
    { id: "CAT-005", name: "Other Items" },
  ];
  const categories = addStartingSubcategories(roots);
  const people = [
    ["Aisha Khan", "Human Resources", "HR Manager"],
    ["Omar Malik", "Technology", "IT Specialist"],
    ["Sana Ahmed", "Operations", "Operations Lead"],
    ["Bilal Raza", "Finance", "Finance Analyst"],
    ["Sara Ali", "Administration", "Office Coordinator"],
    ["Hassan Noor", "Technology", "Systems Engineer"],
  ];
  const employees: Employee[] = people.map(([name, department, role], index) => ({
    id: "EMP-" + String(index + 1).padStart(3, "0"), name, department, role,
  }));

  const catalogue: [string, number, Item["kind"], number, number, string, string?][] = [
    ["Dell Latitude 5440", 1, "Fixed asset", 1, 0, "IT Store", "DL-5440-0832"],
    ["Lenovo ThinkPad T14", 1, "Fixed asset", 1, 0, "IT Store", "LT-T14-1053"],
    ["Dell 24-inch Monitor", 1, "Fixed asset", 18, 5, "IT Store"],
    ["Logitech Wireless Mouse", 1, "Fixed asset", 12, 8, "IT Store"],
    ["Ergonomic Office Chair", 2, "Fixed asset", 24, 4, "Main Store"],
    ["HP LaserJet Pro", 2, "Fixed asset", 1, 0, "Print Room", "HP-LJ-0047"],
    ["A4 Copy Paper", 3, "Consumable", 56, 20, "Stationery Store"],
    ["Black Ballpoint Pen", 3, "Consumable", 86, 25, "Stationery Store"],
    ["A5 Notebook", 3, "Consumable", 17, 15, "Stationery Store"],
    ["Office Welcome Kit", 4, "Consumable", 15, 10, "Main Store"],
    ["Insulated Water Bottle", 4, "Consumable", 19, 8, "Main Store"],
    ["HDMI Cable", 5, "Fixed asset", 5, 6, "IT Store"],
  ];
  const unitPrices = [185000, 242000, 35500, 4200, 28500, 74000, 1350, 110, 350, 2900, 1750, 950];
  const subcategories = ["Computers & laptops", "Computers & laptops", "Monitors", "Peripherals", "Furniture", "Printers & scanners",
    "Paper", "Writing supplies", "Notebooks & filing", "Welcome kits", "Drinkware", "Cables & adapters"];
  const items: Item[] = catalogue.map(([name, category, kind, opening, minimum, location, serial], index) => ({
    id: "ITM-" + String(index + 1).padStart(3, "0"),
    categoryId: categories.find((record) => record.parentId === roots[category - 1].id && record.name === subcategories[index])?.id ?? roots[category - 1].id,
    name, kind, opening, minimum, location,
    serial: serial ?? "",
    photos: [],
    details: { fields: { purchasePrice: String(unitPrices[index]) + ".00", currency: "PKR" }, custom: [] },
  }));

  const today = new Date();
  function monthDate(monthsAgo: number) {
    return dateKey(new Date(today.getFullYear(), today.getMonth() - monthsAgo, 1));
  }
  function daysAgo(days: number) {
    return dateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - days));
  }
  function entry(
    id: string, action: Entry["action"], item: number, quantity: number, date: string,
    employee?: number, condition: Condition = "Good", assignmentId = "",
  ): Entry {
    return {
      id, action, itemId: items[item - 1].id, quantity, date, condition, assignmentId,
      employeeId: employee ? employees[employee - 1].id : "",
      reference: action === "inward" ? "PO-" + id.slice(-3) : "",
      notes: "", photos: [], completed: false,
    };
  }
  return {
    categories, employees, items,
    entries: [
      entry("RCV-001", "inward", 7, 26, monthDate(5)),
      entry("ISS-001", "issue", 7, 15, monthDate(5), 1),
      entry("RCV-002", "inward", 8, 42, monthDate(4)),
      entry("ISS-002", "issue", 8, 24, monthDate(4), 4),
      entry("RCV-003", "inward", 9, 31, monthDate(3)),
      entry("ISS-003", "issue", 9, 20, monthDate(3), 3),
      entry("RCV-004", "inward", 7, 51, monthDate(2)),
      entry("ISS-004", "issue", 7, 34, monthDate(2), 5),
      entry("RCV-005", "inward", 8, 38, monthDate(1)),
      entry("ISS-005", "issue", 8, 27, monthDate(1), 2),
      entry("ASN-001", "assign", 1, 1, daysAgo(14), 2),
      entry("ASN-002", "assign", 3, 8, daysAgo(12), 6),
      entry("ASN-003", "assign", 5, 5, daysAgo(10), 3),
      entry("ASN-004", "assign", 4, 4, daysAgo(8), 1),
      entry("RTN-001", "return", 4, 2, daysAgo(6), 1, "Damaged", "ASN-004"),
      entry("MNT-001", "maintenance", 6, 1, daysAgo(4)),
      entry("ISS-006", "issue", 10, 8, daysAgo(2), 1),
      entry("RCV-006", "inward", 7, 44, monthDate(0)),
      entry("ISS-007", "issue", 9, 18, monthDate(0), 4),
      entry("ASN-005", "assign", 2, 1, daysAgo(0), 4),
    ],
  };
}



export function addMissingSamplePrices(workspace: Workspace): Workspace {
  if (workspace.items.every((item) => item.details)) return workspace;
  const fixture = sampleWorkspace();
  const items = workspace.items.map((item) => {
    if (item.details || item.photos.length) return item;
    const sample = fixture.items.find((record) => record.id === item.id);
    if (!sample || sample.name !== item.name || sample.opening !== item.opening || sample.kind !== item.kind
      || sample.location !== item.location || sample.serial !== item.serial || sample.minimum !== item.minimum) return item;

    const original = categoryPath(workspace.categories, item.categoryId);
    const seeded = categoryPath(fixture.categories, sample.categoryId);
    if (original.sub || original.main?.name !== seeded.main?.name) return item;
    const subcategory = workspace.categories.find((record) => record.parentId === original.main?.id && record.name === seeded.sub?.name);
    return { ...item, categoryId: subcategory?.id ?? item.categoryId, details: sample.details };
  });
  return { ...workspace, items };
}
