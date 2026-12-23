export const valuationReports = {
  valuation: "Inventory value and quantity",
  categoryValue: "Value by main category",
  subcategoryValue: "Value by subcategory",
  categoryQuantity: "Quantity by category and subcategory",
  employeeValue: "Employee inventory value",
} as const;

export type ValuationReport = keyof typeof valuationReports;

export const reports = {
  balances: "Stock balance report",
  ...valuationReports,
  register: "Complete inventory register",
  available: "Available stock",
  low: "Low stock",
  damaged: "Damaged equipment",
  allocated: "Employee asset allocation",
  departments: "Department asset allocation",
  clearance: "Employee clearance",
  missing: "Missing and lost equipment",
  maintenance: "Asset maintenance",
  purchases: "Asset purchase history",
  consumption: "Consumable issuance",
  history: "Assignment and return history",
  activity: "Prototype change history",
};

export type Report = keyof typeof reports;
