# XyricSphere authenticated workspace review

The workspace runs at `/shared-workspace`. The sign-in page uses the existing session service. The authenticated screens below are states inside that route. The local browser demo at `/` shares navigation, fields and dialog primitives and has its own data store. Both remain independent of Nexora.

## Screen inventory

The review covers the authenticated UI. Each row identifies the previous behavior, the change and the verification path. The responsive sweep covers 21 primary destinations and all 19 reports at five sizes. The workflow test covers records and permissions with a disposable database.

| Screen or workflow | Previous condition or gap | Implemented change | Verification |
| --- | --- | --- | --- |
| Workspace header, sidebar, search and menus | Static group headings, minimal breadcrumb and no account panel | Collapsible sections, persistent icon mode, current destination, account details and navigable breadcrumbs. Search retains keyboard actions and permission checks. | Responsive sweep, keyboard and viewer tests |
| Dashboard | Valuation and movement list only | Permission-filtered totals, stock activity by posting date, inventory value split and ranked categories. Links open the applicable list. | Responsive sweep, API and workflow tests |
| Notifications | No shared alert panel | Low stock, due returns, repairs, expiring warranties and pending approvals. Category filter, read state, refresh and links to live lists. | Workflow test and responsive sweep |
| Catalogue and item details | Fixed-width register, limited actions | Search, category, tracking and stock filters, configurable columns, sorting, item creation and editing, archive confirmation and attachments. | Responsive sweep, item create/edit test |
| Main categories and subcategories | Hierarchy without search | Searchable expandable groups, existing creation and rename forms, parent selection and duplicate checks. | Responsive sweep, category tests |
| Employees and employee history | Fixed directory and compact profile | Sortable directory, status and organization filters, required fields, profile details, employment history, archive confirmation and clearance. | Responsive sweep, profile and history tests |
| Departments and designations | Unfiltered lists | Search, status filtering, sortable register, edit and archive controls. | Responsive sweep, master record tests |
| Master data | Settings shortcuts only | Searchable directory linking to permitted organization, employee, inventory and procurement screens. | Responsive sweep |
| Organization, branches and locations | Long unfiltered lists | Search by name, code and branch, branch assignment, separate add and edit flows. | Responsive sweep, administrator and viewer tests |
| Asset register and maintenance | Fixed asset table | Sort, column selection, custody and location filters, warranty visibility, service event forms and history. | Responsive sweep, serialized receipt and lifecycle tests |
| Stock inward and consumables | Recent movements with limited filtering | Grouped receipt and issue fields, cost and quantity checks, evidence, date range, type and note filters. | Responsive sweep, stock posting and retry tests |
| Assignments, returns and clearance | Fixed handover and clearance tables | Search and reset, sortable records, outstanding status, employee selection, return and print workflows. | Responsive sweep, handover and return tests |
| Suppliers, requests and orders | Lists with limited filtering | Separate sortable registers, supplier status, request and order filters, decision and delivery forms, confirmation before closing balances. | Responsive sweep, procurement tests |
| Attachments | Separate upload and preview controls | Shared dialog, input states, upload validation and retry, photo and PDF evidence. | Storage, authorization and recovery tests |
| Reports | Fixed report columns | Searchable catalogue, full-width preview, date and category filters, page sorting, column selection, totals, print and CSV. | All 19 report previews, maintenance export and mobile drawer |
| User accounts, access and audit | Basic lists and edit forms | Searchable accounts, role assignment and permissions, audit search and sorting. | Responsive sweep, administrator and viewer tests |
| Shared controls | Inconsistent labels, spacing and feedback | Common field, button, table, badge, filter and dialog styles, required markers, inline validation, keyboard focus and reduced motion. | Browser and type checks |

## Data boundaries

- Inventory counts and low stock use the as-of-today reports. Held fixed asset units come from valuation. Assigned, available and repair counts refer to serialized assets. Employees exclude archived profiles. Pending returns count open handovers.
- A plus sign means the existing endpoint returned a full page with more records available. The movement chart uses the latest 50 posted records and groups them by posting date. It does not extrapolate older activity. Valuation never combines currencies.
- Notifications are computed from authorized records. Read status lasts until the session ends or the page reloads. Limited lists display a notice. No background delivery or shared read receipts are implied.
- Sorting, row density and column visibility apply to loaded records. Server pagination and filtered CSV exports still use the existing endpoints. The browser has no unrestricted bulk write or delete actions.
- Master data follows the current schema. Reference values such as employment status and asset condition use the supported enums. No new server settings, password reset service or configuration tables are required.

## Reproduce the checks

Run `scripts/verify-release.ps1` with the configured object store fixture for the production build, unit, integration and browser checks. The shared browser test runs the responsive sweep in its existing administrator session. Run `npm.cmd run test:browser:shared` against a fresh disposable test database with the fixture environment configured. Set `XYRIC_UI_EVIDENCE` to a private folder to capture screenshots. The sweep checks page-level overflow, JavaScript errors, navigation, report totals, and draft protection. Wide tables scroll within their own labeled region.
