# Prototype audit

This audit compares the interactive prototype with the [project brief](../PROJECT-BRIEF.md) and [delivery roadmap](../ROADMAP.md). The prototype uses sample data and keeps its records and attachments in the current browser.

## Workflow fixes

| Area | Available in the prototype | Remaining work |
| --- | --- | --- |
| Dashboard | Stock and asset KPIs, assignment and return activity filters, low-stock alerts, stock movement, allocation and consumption charts, and departmental allocation | Live shared data and external notification delivery |
| Inventory and categories | Create, edit, archive and restore, detail fields, photo attachments, category filters, a template-based Excel import, and an inventory register with Excel and printable PDF output | Shared catalogue editing and archival. The live catalogue includes default category seeding. |
| Employee directory | Create and edit profiles, review current assignments, print clearance, and export employee allocation | HR master integration and shared personnel records |
| Assignment and returns | Multi-item handovers, printable handover and acknowledgment, outstanding quantities, serialized assignment protection, return condition, and photos | Server-side posting, permissions, and shared attachments |
| Receipts and consumables | Supplier master, invoice PDF attachments, employee and department issuance, and in-app low-stock alerts | External notifications and shared supplier records |
| Maintenance | Reported, under inspection, under repair, repaired and unrepairable states. Open maintenance from available, damaged, or repair-queue stock. | Server-side lifecycle and audit controls |
| Reports | The twelve requested report views, relevant filters, CSV and Excel downloads, printable PDF output, and browser-local change history | Protected shared reporting and an immutable audit trail |
| Data, identity, and storage | Browser persistence plus a separate shared workspace with Redis login, role administration, PostgreSQL catalogue, transactional receipts and consumable issues, role-checked private photos and PDFs for live records, and append-only server audit | Migration of shared employees, asset workflows, supplier records, and remaining reports. HR integration requires an authorized source system. |

## Using the fixes

- **Inventory** — Use **Import Excel** to download the template and import new items. Add any new categories first. Open an item to archive it, or use the **Archived items** filter to restore it. Archiving preserves history and is blocked while the item has active assignments or maintenance.
- **Assignments** — Use **Add another item** to post several stock lines in one handover. Open a saved assignment to print the handover or acknowledgment.
- **Employees** — Open an employee to print the outstanding equipment checklist or export current allocations.
- **Stock inward** — Attach a PDF when posting, or attach or replace it from the saved receipt.
- **Maintenance** — Choose the stock source at intake, then update the status from the saved entry. Repaired units return to available stock. Unrepairable units remain unavailable.
- **Reports** — Choose a report, use the filters that apply, and export the filtered rows. **Print / Save PDF** opens the browser print dialog.
- **Record details** — Use **Additional details** while creating a record or **Edit details** after posting. Up to eight custom name and value pairs can be saved. Supporting edits preserve posted quantities, dates, linked records, and stock history.

The [developer setup guide](developer-setup.md) describes the local preview. The [shared workspace guide](shared-workspace.md) covers its service setup. Use synthetic information in the browser prototype.
