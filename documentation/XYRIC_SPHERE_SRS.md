# XyricSphere software requirements

**Product** XYRIC SPHERE by XYRIC SOLUTIONS

**Tagline** Everything. Organized. Connected.

XyricSphere manages office assets, IT equipment, stationery and consumables from receipt through assignment, return, maintenance and disposal. It owns its organization, people, authentication, inventory, evidence and reporting records. Run it on private infrastructure with dedicated PostgreSQL and private document storage. Use the [project brief](../PROJECT-BRIEF.md) for detailed field and workflow requirements, with the independent employee master required by this directive.

| Area | Acceptance requirements |
| --- | --- |
| Organization and identity | Manage organizations, branches, locations, users and configurable permissions. Enforce scope on the server for every read and write. |
| Employee master | Maintain employee, department, designation, location and status history. Print clearance with outstanding items when employment ends. |
| Catalogue | Manage items, individual serialized assets and quantity-based consumables. Provide separate Main Categories and Subcategories menus under Categories, an expandable hierarchy, stable codes, filters, import/export and historical archival. |
| Evidence and details | Add photos during posting or from the saved entry. Add fields for supporting details. Keep posted quantities, dates and linked records intact during supporting changes. Authenticate viewing and retain who added the file and when. |
| Assignment and returns | Assign several lines to an employee in one handover. Record condition, acknowledgment, expected and actual return dates, partial returns and the resulting disposition. Keep handover, return and allocation history. |
| Procurement and stock | Manage suppliers, purchase requests, orders, receipts and consumable issues. Require a stock ledger entry for every movement, atomically with posting. Reconcile quantities and preserve original postings. |
| Asset lifecycle | Track service activity, warranty, repair, damage, disposal, loss and depreciation. Only usable returned or repaired stock becomes available. |
| Dashboard | Show total asset value, consumable value and category value with quantity and status indicators. Keep currencies separate and expose unpriced entries. |
| Reports | Open report options in the secondary sidebar, then open the chosen report in a full-screen view. Provide dates, search, relevant employee/department/category/subcategory/item/status filters, inventory value and quantity, Excel and CSV exports, and printable PDF. Keep exports aligned with visible filter and date scope. |
| Operations | Deliver private deployment, HTTPS, logs, health checks, dedicated backup and restore procedures, and release verification. |

## Roles

Seed Super Administrator, HR Manager, HR Officer, Inventory Manager, Procurement Officer, Finance Manager, Department Manager and Management Viewer. Define grants by action and organization or branch. Establish who can submit, approve, post, reverse, view cost, export or administer by workflow before building that workflow. Start from the [current role behavior](../docs/shared-workspace.md#role-and-workflow-boundaries).

## Release gates

Serialized assets have unique identities and a single active assignment. Concurrent posts preserve available quantity and returned quantity constraints. Damaged, lost and disposed assets remain outside available stock. Critical changes are audited and posted history is preserved. Each delivered workflow requires a working screen, server-side validation and authorization, persistent data, and passing tests. Use navy, blue, white and slate with consistent typography, responsive navigation, and accessible controls.
