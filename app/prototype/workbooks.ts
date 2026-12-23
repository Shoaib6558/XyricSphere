import { addItem, type ItemInput, type Kind, type Workspace } from "./model";

export const inventoryHeaders = ["Item name", "Category", "Tracking type", "Opening quantity", "Minimum stock", "Storage location", "Serial number", "SKU"];
export type ReportValue = string | number;

function safeCsv(value: ReportValue) {
  const text = String(value);
  const safe = typeof value === "string" && /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function downloadCsv(name: string, headings: string[], rows: ReportValue[][]) {
  const csv = [headings, ...rows].map((row) => row.map(safeCsv).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name + ".csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadWorkbook(name: string, headings: string[], rows: ReportValue[][]) {
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  const header = headings.map((value) => ({ value, type: String, fontWeight: "bold" as const }));
  const body = rows.map((row) => row.map((value) => typeof value === "number" ? { value, type: Number } : { value, type: String }));
  await writeExcelFile([header, ...body]).toFile(name + ".xlsx");
}

export async function readInventoryWorkbook(file: File) {
  if (!file.name.toLowerCase().endsWith(".xlsx") || file.size < 1 || file.size > 2 * 1024 * 1024) {
    throw new Error("Choose an .xlsx workbook up to 2 MB.");
  }
  const { readSheet } = await import("read-excel-file/browser");
  const [heading, ...rows] = await readSheet(file);
  if (!heading || !inventoryHeaders.every((label, index) => String(heading[index] ?? "").trim().toLowerCase() === label.toLowerCase())) {
    throw new Error("Use the inventory template and keep its column headings in order.");
  }
  const nonempty = rows.filter((row) => row.some((cell) => cell !== null));
  if (!nonempty.length || nonempty.length > 500) throw new Error("The inventory sheet needs between 1 and 500 rows.");
  return nonempty;
}

export function importInventory(workspace: Workspace, rows: unknown[][]) {
  return rows.reduce((data, row, index) => {
    try {
      const [name, categoryName, kind, opening, minimum, location, serial, sku] = inventoryHeaders.map((_, column) => {
        const cell = row[column];
        if (cell === null || cell === undefined) return "";
        if (typeof cell !== "number" && typeof cell !== "string") throw new Error("Enter text or a number in each column.");
        return String(cell).trim();
      });
      const category = data.categories.find((entry) => entry.name.toLowerCase() === categoryName.toLowerCase());
      if (!category) throw new Error("Use an existing category.");
      if (kind !== "Fixed asset" && kind !== "Consumable") throw new Error("Use Fixed asset or Consumable as the tracking type.");
      if ([name, location, serial, sku].some((value) => value.length > 90)) throw new Error("Each text value must be 90 characters or less.");
      if (sku && data.items.some((item) => item.details?.fields.sku?.toLowerCase() === sku.toLowerCase())) {
        throw new Error("This SKU is already in use.");
      }
      const input: ItemInput = {
        name, categoryId: category.id, kind: kind as Kind, location, serial,
        opening: Number(opening), minimum: Number(minimum), photos: [],
        details: { fields: sku ? { sku } : {}, custom: [] },
      };
      return addItem(data, input);
    } catch (error) {
      throw new Error("Inventory row " + (index + 2) + ": " + (error instanceof Error ? error.message : "Invalid values."));
    }
  }, workspace);
}

export function printDocument(title: string, headings: string[], rows: ReportValue[][], notes: string[] = []) {
  const frame = document.createElement("iframe");
  frame.title = "Printable " + title;
  frame.style.cssText = "position:fixed;width:1px;height:1px;bottom:0;right:0;opacity:0;pointer-events:none";
  document.body.appendChild(frame);
  const printable = frame.contentDocument;
  const windowToPrint = frame.contentWindow;
  if (!printable || !windowToPrint) {
    frame.remove();
    throw new Error("Unable to open the print preview.");
  }
  printable.title = "XyricSphere — " + title;
  const style = printable.createElement("style");
  style.textContent = "@page{margin:16mm}body{font:13px system-ui;color:#15243a}p{margin:0 0 8px}table{border-collapse:collapse;width:100%;margin:18px 0}th,td{border:1px solid #a9b5c3;padding:7px;text-align:left;overflow-wrap:anywhere}th{background:#ecf1f8}tr{break-inside:avoid}";
  printable.head.appendChild(style);
  const brand = printable.createElement("p");
  brand.textContent = "XyricSphere";
  const heading = printable.createElement("h1");
  heading.textContent = title;
  printable.body.append(brand, heading);
  for (const note of notes) {
    const paragraph = printable.createElement("p");
    paragraph.textContent = note;
    printable.body.appendChild(paragraph);
  }
  const table = printable.createElement("table");
  const head = table.createTHead().insertRow();
  for (const label of headings) {
    const cell = printable.createElement("th");
    cell.scope = "col";
    cell.textContent = label;
    head.appendChild(cell);
  }
  const tbody = table.createTBody();
  for (const row of rows) {
    const output = tbody.insertRow();
    for (const value of row) output.insertCell().textContent = String(value);
  }
  printable.body.appendChild(table);
  for (const label of notes.length ? ["Prepared by ____________________", "Reviewed / acknowledged by ____________________"] : []) {
    const signature = printable.createElement("p");
    signature.textContent = label;
    printable.body.appendChild(signature);
  }
  windowToPrint.addEventListener("afterprint", () => frame.remove(), { once: true });
  windowToPrint.focus();
  windowToPrint.print();
}
