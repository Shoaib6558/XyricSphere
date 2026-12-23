# Prototype audit

This audit compares the interactive browser-local prototype with the [project brief](../PROJECT-BRIEF.md) and the [roadmap](../ROADMAP.md). The prototype uses sample data and saves changes and photos in the current browser.

## Details that can be added

- **Inventory** — From **Add item** or **Edit item**, open **Additional details**. Fields include description, brand, model, SKU, unit of measurement, purchase date and price, currency, supplier, warranty expiry, and remarks.
- **Posted entries** — Open **Additional details** while creating an entry. To add details afterward, open the posted record and choose **Edit details**. Receipts support invoice, supplier, unit cost, computed total, warranty, and receiving information. Assignments support expected return, issue condition, issuer, and acknowledgment. Returns, consumable issues, and maintenance have fields for their supporting information.
- **Employees** — Create or edit the employee record to add joining date, employment status, contact details, or office location.
- **Custom information** — The same details panel accepts up to eight extra name and value pairs on each supported record. Open the saved record to review the details. **Add Photo** remains available in the record's Photos section.

Saved entry edits update supporting information while preserving the posted item, quantity, date, employee, return condition, and photos. A purchase reference can be corrected on a receipt.

## Findings by area

| Area | Available in the prototype | Missing against the brief |
| --- | --- | --- |
| Dashboard | Inventory, available units, assignments, low-stock counts, stock movement chart, category chart, and recent entries | Full KPI set and dedicated departmental allocation, maintenance, damage, and consumption views |
| Inventory and categories | Create and edit item details, photo attachments, search, category and low-stock filters, and custom categories | Item deactivation, inventory Excel import, Excel/PDF export, and production catalogue seeding |
| Employee directory | Create and edit profiles, see current assigned equipment, and add custom details | HR master integration, automated clearance checklist, and role administration |
| Asset assignment and returns | Issue to an employee, track outstanding quantities, prevent duplicate serialized assignments, and record return condition and photos | Multi-item handovers, printable handover and acknowledgment forms, employee allocation export, and processing returned items through repair or clearance |
| Stock receipts and consumables | Post receipts and employee issues, store receipt and issue details, and update quantities | Department-only issuance, PDF invoice attachments, supplier master, and automatic low-stock notifications |
| Maintenance | Open and complete a maintenance entry, record service details, and restore availability on completion | Full inspection, repair, and unrepairable lifecycle, plus transitions from damaged and repair returns |
| Reports | Current stock balances with CSV export and searchable entry history | Remaining report types, date and department filters, Excel/PDF export, and audit reporting |
| Data, identity, and storage | Browser persistence and a standalone API/database foundation | Shared business records, login and role permissions, immutable audit trail, private object storage, and server-side posting transactions |

For the implementation sequence, see the [roadmap](../ROADMAP.md). The browser prototype is intended for synthetic data.
