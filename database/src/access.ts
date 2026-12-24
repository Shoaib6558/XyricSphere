export const defaultOrganizationId = "00000000-0000-4000-8000-000000000001";

export const permissionLabels = {
  "inventory.read": "View inventory, valuations and attachments",
  "catalogue.write": "Create inventory items and categories",
  "stock.post": "Post receipts and consumable issues",
  "attachment.write": "Add photos and documents",
  "organization.manage": "Manage the organization, branches and locations",
  "audit.read": "View the audit history",
  "employee.read": "View employees and employment history",
  "employee.manage": "Manage employee records, departments and designations",
  "assignment.read": "View handovers, returns, and employee clearance",
  "assignment.manage": "Post handovers and returns and add their evidence",
  "procurement.read": "View procurement and receipt evidence",
  "procurement.manage": "Maintain suppliers, submit requests and issue orders",
  "procurement.approve": "Approve or reject purchase requests",
  "lifecycle.manage": "Record maintenance, loss and disposal",
  "lifecycle.depreciation": "Set asset depreciation basis",
};
export type Permission = keyof typeof permissionLabels;
export const permissions = Object.keys(permissionLabels) as Permission[];

const viewInventory: Permission[] = ["inventory.read"];
const manageAssignments: Permission[] = ["assignment.read", "assignment.manage"];
const manageEmployees: Permission[] = [...viewInventory, "employee.read", "employee.manage", ...manageAssignments];

export const defaultRoles = {
  super_admin: { name: "Super Administrator", permissions },
  hr_manager: { name: "HR Manager", permissions: manageEmployees },
  hr_officer: { name: "HR Officer", permissions: manageEmployees },
  inventory_manager: { name: "Inventory Manager", permissions: [...viewInventory, "catalogue.write", "stock.post", "attachment.write", ...manageAssignments, "procurement.read", "lifecycle.manage"] },
  procurement_officer: { name: "Procurement Officer", permissions: [...viewInventory, "procurement.read", "procurement.manage"] },
  finance_manager: { name: "Finance Manager", permissions: [...viewInventory, "procurement.read", "procurement.approve", "lifecycle.depreciation"] },
  department_manager: { name: "Department Manager", permissions: viewInventory },
  viewer: { name: "Management Viewer", permissions: viewInventory },
} satisfies Record<string, { name: string; permissions: Permission[] }>;

export type Role = keyof typeof defaultRoles;
export const roles = Object.keys(defaultRoles) as Role[];
