# XyricSphere — HR Inventory & Office Asset Management System

## 1. Project Objective

Develop a professional, modern, responsive web application called **XyricSphere**.

The application will be used by the HR and Administration departments to manage all office equipment, IT assets, stationery, consumables, and other items purchased or provided by the company to its employees.

The system must maintain accurate inventory records, track asset assignments to employees, manage stock availability, record returns, and generate management reports.

This must be a functional application connected to a real database, not just a UI prototype or static dashboard.

## 2. Core Modules

### A. Dashboard

Create a professional dashboard displaying:

- Total Inventory Items
- Total Asset Quantity
- Total Assigned Assets
- Available Stock
- Items Under Maintenance
- Damaged Items
- Total Employees with Assigned Equipment
- Low Stock Alerts
- Recent Asset Assignments
- Recent Asset Returns
- Monthly Inventory Distribution

Include visual charts:
- Inventory by Category
- Assigned vs Available Assets
- Asset Distribution by Department
- Monthly Asset Allocation
- Stock Consumption Trends

### B. Inventory Master

Create a centralized inventory management module.

Every inventory item should have:

- Item ID (automatically generated)
- Item Name
- Item Category
- Item Description
- Brand
- Model
- Serial Number (where applicable)
- SKU / Product Code
- Unit of Measurement
- Purchase Date
- Purchase Price
- Supplier Name
- Warranty Expiry Date
- Minimum Stock Level
- Current Stock
- Available Quantity
- Assigned Quantity
- Damaged Quantity
- Item Status
- Location / Storage Area
- Item Image
- Remarks

Allow users to:
- Add new inventory items.
- Edit existing items.
- Delete or deactivate items.
- Search and filter inventory.
- Import inventory through Excel.
- Export inventory to Excel/PDF.
- View complete item details.

### C. Inventory Categories

Create predefined categories, with the ability to add custom categories.

Initial categories:

1. IT Equipment
   - Laptop
   - Desktop Computer
   - Monitor
   - Keyboard
   - Mouse
   - Headphones
   - Webcam
   - Laptop Charger
   - USB Hub
   - External Hard Drive

2. Office Equipment
   - Office Chair
   - Office Table
   - Printer
   - Scanner
   - Projector

3. Stationery
   - Pens
   - Pencils
   - Notebooks
   - Diaries
   - Registers
   - Files
   - Paper
   - Staplers
   - Markers

4. Employee Accessories
   - ID Cards
   - Bags
   - Water Bottles
   - Office Kits

5. Other Items
   - Custom items

Important: Differentiate between fixed assets and consumable inventory.

### D. Employee Asset Assignment

This is one of the most important modules.

Create an employee equipment allocation system.

When HR issues an item to an employee, the system should record:

- Assignment ID
- Employee ID
- Employee Name
- Department
- Designation
- Item Name
- Asset ID
- Serial Number
- Quantity Issued
- Issue Date
- Expected Return Date (if applicable)
- Actual Return Date
- Condition at Issue
- Issued By
- Employee Acknowledgment
- Assignment Status
- Remarks

Features:

- Assign multiple items to one employee.
- Assign individual serialized assets.
- Assign consumable items in quantities.
- View all assets currently assigned to an employee.
- Generate an employee-wise asset allocation report.
- Print an Asset Handover Form.
- Generate an employee acknowledgment document.
- Maintain complete assignment history.

### E. Asset Return Management

Create a dedicated return management module.

When an employee returns equipment:

- Select Employee.
- Select Assigned Asset.
- Enter Return Date.
- Record Returned Quantity.
- Record Physical Condition.
- Add Remarks.
- Upload Return Images if required.
- Select Return Status.

Return conditions:

- Good
- Damaged
- Under Repair
- Missing
- Lost

Automatically update inventory quantities after return.

Never allow an asset to be assigned to multiple employees simultaneously.

### F. Stock Inward / Procurement

Manage new inventory purchases and stock receipts.

Fields:

- Purchase Reference
- Purchase Date
- Supplier
- Invoice Number
- Item
- Quantity Purchased
- Unit Cost
- Total Cost
- Warranty
- Received By
- Storage Location
- Invoice Attachment

Automatically increase inventory stock when a purchase receipt is confirmed.

### G. Stock Issuance / Consumables

For consumable items such as stationery, diaries, notebooks, pens and paper:

- Issue items to employees or departments.
- Record quantities issued.
- Track issuance dates.
- Record issued by.
- Monitor monthly consumption.
- Maintain department-wise consumption reports.
- Set minimum stock levels.
- Generate low-stock notifications.

Consumable items should not require individual serial numbers or return records.

### H. Asset Maintenance

Create an equipment maintenance module.

Track:

- Asset ID
- Asset Name
- Employee / Current Holder
- Maintenance Date
- Issue Description
- Service Provider
- Repair Cost
- Warranty Status
- Maintenance Status
- Completion Date
- Remarks

Maintenance statuses:
- Reported
- Under Inspection
- Under Repair
- Repaired
- Unrepairable

### I. Employee Management

Create an employee directory or integrate with the existing HR employee master.

Employee fields:

- Employee ID
- Full Name
- Department
- Designation
- Joining Date
- Employment Status
- Email
- Contact Number
- Office Location

Important: Do not create duplicate employee records if an existing HR employee master is available. Use employee IDs and database relationships.

When an employee resigns or is terminated, generate an asset clearance checklist showing all outstanding company equipment.

### J. Reports & Analytics

Create a dedicated reporting module.

Required reports:

1. Complete Inventory Register
2. Employee-wise Asset Allocation
3. Department-wise Asset Allocation
4. Available Stock Report
5. Low Stock Report
6. Damaged Equipment Report
7. Missing Equipment Report
8. Asset Maintenance Report
9. Asset Purchase History
10. Consumable Issuance Report
11. Employee Clearance Report
12. Asset Assignment and Return History

Allow filtering by:
- Date Range
- Employee
- Department
- Category
- Item
- Asset Status

Allow exports in Excel, CSV and PDF.

### K. Entry Photo Attachments

- Show an optional **Add Photo** button on inventory and asset records, assignments, returns, stock receipts, consumable issues, and maintenance records.
- Let authorized users attach one or more photos while creating or posting an entry. Keep the photos with that entry when it saves successfully. Show upload errors and let users retry without creating a duplicate entry or stock movement.
- Keep **Add Photo** available from the saved entry's detail view, including after posting. Adding a photo to a posted entry must leave the posted quantities, dates, and stock movements intact.
- Let users choose photos from their device or take one with the camera on supported mobile devices. Show thumbnails before saving and let authorized viewers open photos from the entry.
- Store photos privately and link each to the specific entry with the uploader and upload time. Validate file type and size on the server, check record permissions for uploads and viewing, and audit additions to posted entries.

## 3. Asset Status Management

Implement the following statuses:

- Available
- Assigned
- Under Maintenance
- Damaged
- Lost
- Retired
- Disposed

For serialized assets, track each physical unit separately using a unique Asset ID.

For consumables, maintain quantity-based stock.

## 4. User Roles and Permissions

Implement role-based access control.

### Super Admin
- Full system access.
- Manage users and permissions.
- View all records.
- Manage system settings.

### HR Manager
- Manage employees.
- Issue and receive assets.
- View employee allocation.
- Manage employee clearance.

### Inventory Manager
- Manage inventory.
- Record purchases.
- Manage stock.
- Update asset status.
- Manage maintenance.

### Management / Viewer
- View dashboards.
- Access reports.
- View inventory and asset allocations.
- No modification permissions.

## 5. UI/UX Requirements

Develop a modern enterprise-level interface.

Design inspiration:
- Odoo ERP
- Zoho Inventory
- SAP Fiori
- Modern SaaS dashboards

Design specifications:

- Professional blue, white and slate-grey color scheme.
- Clean sidebar navigation.
- Modern dashboard cards.
- Responsive tables.
- Advanced search and filters.
- Pagination.
- Sorting.
- Modal forms.
- Confirmation dialogs.
- Status badges.
- Clear empty states.
- Responsive design for desktop, tablet and mobile.

Navigation:

1. Dashboard
2. Inventory
3. Asset Categories
4. Employee Directory
5. Asset Assignment
6. Asset Returns
7. Stock Inward
8. Consumables
9. Maintenance
10. Reports
11. User Management
12. Settings

## 6. Technical Requirements

Before implementation, inspect the existing repository and identify its current technology stack.

Do not overwrite or unnecessarily replace existing architecture.

If starting from scratch, use:

Frontend:
- Next.js
- TypeScript
- Tailwind CSS
- Shadcn UI
- Recharts

Backend and infrastructure:
- Independent Express API on Node.js with TypeScript.
- PostgreSQL with Drizzle ORM and versioned migrations.
- Redis for sessions and BullMQ for background jobs.
- Private S3-compatible storage for photos and documents.

Authentication:
- Secure login.
- Role-based access control.
- Protected routes.

Database:
Create properly normalized database tables for:
- Users
- Employees
- Departments
- Inventory Categories
- Inventory Items
- Individual Assets
- Stock Transactions
- Asset Assignments
- Assignment Details
- Asset Returns
- Purchases
- Suppliers
- Maintenance Records
- Entry Photo Attachments (record reference, private storage key, uploader, and upload time)
- Audit Logs

## 7. Important Business Logic

Implement these rules:

1. Stock must automatically decrease when items are issued.
2. Stock must increase when items are returned in usable condition.
3. Damaged returns must be transferred to damaged inventory, not available stock.
4. Lost items must not be included in available stock.
5. Serialized assets must have unique serial numbers or asset IDs.
6. Prevent duplicate assignment of an already assigned serialized asset.
7. Prevent issuing more consumable quantity than available stock.
8. Every inventory movement must generate a stock transaction.
9. Never permanently delete historical assignment or transaction records.
10. All critical actions must be recorded in audit logs.
11. Use database transactions to ensure inventory and assignment records remain synchronized.
12. Maintain an accurate stock reconciliation.

## 8. Development Approach

See [ROADMAP.md](ROADMAP.md) for the active phases, acceptance criteria, and project architecture.

## 9. Quality Requirements

- No fake data in production.
- No non-functional buttons.
- No static dashboard metrics.
- No duplicate inventory transactions.
- No broken navigation.
- Proper form validation.
- Proper error handling.
- Loading states and success notifications.
- Database-backed reporting.
- Unit and integration tests.
- Secure authorization on backend endpoints.

## 10. First Task

Do not immediately start writing code.

First inspect the complete existing repository.

Then provide:

1. Existing technology stack.
2. Current project structure.
3. Recommended application architecture.
4. Proposed database schema and relationships.
5. Implementation roadmap.
6. Potential technical risks.

Wait for approval before making major architectural changes.

After approval, implement each phase systematically.

The final product must be a production-ready HR Inventory and Office Asset Management System, not merely a demonstration dashboard.