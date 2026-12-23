import type { Action } from "./model";

export type DetailField = {
  key: string;
  label: string;
  type?: "date" | "number" | "email" | "tel" | "textarea";
  options?: string[];
};

export type RecordDetails = {
  fields: Record<string, string>;
  custom: { label: string; value: string }[];
};

export const itemFields: DetailField[] = [
  { key: "description", label: "Description", type: "textarea" },
  { key: "brand", label: "Brand" },
  { key: "model", label: "Model" },
  { key: "sku", label: "SKU / product code" },
  { key: "unit", label: "Unit of measurement" },
  { key: "purchaseDate", label: "Purchase date", type: "date" },
  { key: "purchasePrice", label: "Purchase price", type: "number" },
  { key: "currency", label: "Currency code" },
  { key: "supplier", label: "Supplier name" },
  { key: "warrantyExpiry", label: "Warranty expiry", type: "date" },
  { key: "remarks", label: "Remarks", type: "textarea" },
];

export const employeeFields: DetailField[] = [
  { key: "joiningDate", label: "Joining date", type: "date" },
  { key: "employmentStatus", label: "Employment status", options: ["Active", "On leave", "Resigned", "Terminated"] },
  { key: "email", label: "Work email", type: "email" },
  { key: "phone", label: "Contact number", type: "tel" },
  { key: "office", label: "Office location" },
];

export const entryFields: Record<Action, DetailField[]> = {
  inward: [
    { key: "purchaseDate", label: "Purchase date", type: "date" },
    { key: "supplier", label: "Supplier name" },
    { key: "invoice", label: "Invoice number" },
    { key: "unitCost", label: "Unit cost", type: "number" },
    { key: "currency", label: "Currency code" },
    { key: "warrantyExpiry", label: "Warranty expiry", type: "date" },
    { key: "receivedBy", label: "Received by" },
    { key: "storage", label: "Receipt storage location" },
  ],
  assign: [
    { key: "expectedReturn", label: "Expected return date", type: "date" },
    { key: "issuedBy", label: "Issued by" },
    { key: "issueCondition", label: "Condition at issue", options: ["New", "Good", "Fair", "Worn"] },
    { key: "acknowledgment", label: "Employee acknowledgment", options: ["Pending", "Acknowledged"] },
  ],
  return: [
    { key: "receivedBy", label: "Received by" },
    { key: "inspection", label: "Inspection notes", type: "textarea" },
  ],
  issue: [
    { key: "issuedBy", label: "Issued by" },
    { key: "purpose", label: "Issue purpose" },
  ],
  maintenance: [
    { key: "issue", label: "Issue description", type: "textarea" },
    { key: "serviceProvider", label: "Service provider" },
    { key: "repairCost", label: "Repair cost", type: "number" },
    { key: "currency", label: "Currency code" },
    { key: "warrantyStatus", label: "Warranty status", options: ["Under warranty", "Out of warranty", "Unknown"] },
  ],
};

function fieldValue(field: DetailField, value: string) {
  if (field.options && !field.options.includes(value)) throw new Error("Choose a valid " + field.label.toLowerCase() + ".");
  if (field.type === "number" && !/^\d{1,8}(\.\d{1,2})?$/.test(value)) {
    throw new Error(field.label + " must be a non-negative amount with up to two decimal places.");
  }
  if (field.key === "currency") {
    if (!/^[a-z]{3}$/i.test(value)) throw new Error("Enter a three-letter currency code, such as PKR or USD.");
    return value.toUpperCase();
  }
  return value;
}

export function readRecordDetails(data: FormData, fields: DetailField[]): RecordDetails {
  const values: RecordDetails["fields"] = {};
  for (const field of fields) {
    const value = String(data.get("detail-" + field.key) ?? "").trim();
    if (value) values[field.key] = fieldValue(field, value);
  }

  const custom: RecordDetails["custom"] = [];
  const reserved = new Set(fields.map((field) => field.label.toLowerCase()));
  const labels = data.getAll("customLabel");
  const entries = data.getAll("customValue");
  if (labels.length > 8 || labels.length !== entries.length) throw new Error("Use up to eight custom details.");
  for (const [index, rawLabel] of labels.entries()) {
    const label = String(rawLabel).trim();
    const value = String(entries[index]).trim();
    if (!label && !value) continue;
    if (!label || !value) throw new Error("Enter both a name and a value for each custom detail.");
    if (label.length > 60 || value.length > 300) throw new Error("Keep custom names at 60 characters and values at 300 characters or less.");
    if (reserved.has(label.toLowerCase())) throw new Error("Use a distinct name for each custom detail.");
    reserved.add(label.toLowerCase());
    custom.push({ label, value });
  }
  return { fields: values, custom };
}
