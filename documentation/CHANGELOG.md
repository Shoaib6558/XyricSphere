# XyricSphere changelog

## Unreleased

- Added a product creation dialog to Inventory. The searchable product list shows SKU and unit, and refreshes after saving without reloading the page.

- Updated the authenticated workspace with navigable breadcrumbs, collapsible navigation, permission-aware analytics, live alerts and a searchable master data directory. Standardized tables, forms, filters and dialog feedback. See [the screen inventory and verification guide](enterprise-review.md).

- Integrated the animated XyricSphere sign-in screen with the shared workspace session API. The branding and motion styles are scoped to sign-in. Password help directs users to their administrator, and the demo workspace remains accessible.

- Added a collapsible sidebar, permission-aware Settings navigation and keyboard shortcuts for common actions. Grouped entry fields, added attachment previews and sticky actions, and refined typography and reduced-motion support.
- Added searchable stock movement notes in migration 0010. Apply the migration before deploying the new API.

- Matched the workspace and sign-in colors to the nine-tile logo with deep navy, cobalt, periwinkle, and lime accents.

- Applied the nine-tile XyricSphere logo to sign-in, navigation, and the browser tab.

- Updated the XyricSphere logo, browser icon, and shared color theme with deep teal, brass accents, and a coordinated chart palette.

- Unified the prototype and shared workspace navigation. Added a searchable report sidebar, full-screen report previews, and Settings for creating users and managing master data.

- Added a persistent local testing workspace with sign-in, private attachments, and a sample stock receipt.

- Added a loopback-only private staging stack and an acceptance rehearsal through the real Nginx proxy.

- Added a paired database and private object-store restore rehearsal and verified attachment checksums before download.

- Added serialized asset maintenance, loss, recovery, disposal, evidence, and straight-line depreciation reports.
- Added 15 protected, filterable shared reports with full-screen viewing, CSV export, and print.
- Added a private HTTPS proxy template and a disposable release verification and database restore script.

- Added suppliers, purchase approvals, purchase orders, partial goods receipts, delivery photos and PDFs, and a low-stock catalogue filter.

- Added multi-item employee handovers, partial returns, serialized custody, clearance checklists, printable acknowledgment, and private evidence on handovers and returns.

- Added editable shared catalogue records, category renaming, archive and restore, serialized receipt posting, an individual asset register, warranty details, history, and asset photos.

- Added a shared employee directory with scoped departments and designations, office locations, search and filters, profile history, and archive and restore.

- Added organization profiles, branches, locations, eight configurable role templates, and organization-scoped catalogue, stock, valuation, media and audit access.
- Added an additive upgrade for existing data with two-organization API and shared workspace browser tests.

- Grouped the independent source, migrations, tests and guides into the approved workspace layout.
- Added a local Docker Compose workflow and browser checks for categories and reports. Kept report titles below the sticky toolbar when keyboard focus moves into the report.

- Added the Phase 0 repository assessment, independent architecture, target folder layout, data design, delivery controls and private deployment plan.

## Existing prototype baseline

- Added separate Main Categories and Subcategories menus with an expandable hierarchy.
- Added dashboard valuation and quantity summaries, search and filters, and full-screen reports opened from the secondary sidebar with date controls.
- Added a PostgreSQL-backed shared catalogue, stock movements, Redis sessions, role administration, append-only audit, and optional private attachments for items and movements.
