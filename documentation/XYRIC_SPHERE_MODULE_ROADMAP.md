# XyricSphere module roadmap

Each phase closes after its acceptance evidence is reviewed. See [current status](PHASE_STATUS.md).

| Phase | Scope | Depends on | Acceptance |
| --- | --- | --- | --- |
| P0 | Repository inspection, requirements, architecture and risks | Existing checkout | Confirm the stack, target layout, data design, private deployment and release gates. Obtain owner approval. |
| P1 | UI and design system, requested repository layout | P0 | Preserve entry points, migration history and demo data origin. Check responsive category menus, secondary report sidebar and full-screen report navigation. |
| P2 | Authentication, organizations, branches, locations, configurable roles | P1 | Test session lifecycle, role and organization scope, protected reads and writes, and audit attribution. |
| P3 | Independent employee, department and designation master | P2 | Persist scoped records, handle archival and keep stable relationships and employee history. |
| P4 | Inventory master, categories, individual assets and entry media | P2 | Persist category hierarchy and assets, enforce unique codes and serials, and test authorized photo upload during creation and from saved entries. |
| P5 | Asset assignment, partial returns, evidence and clearance | P3, P4, stock ledger foundation | Post atomic handovers and returns, prevent duplicate assignment and over-return, and verify usable and damaged disposition. |
| P6 | Procurement, stock receipts and consumable issues | P3, P4 | Close partial receipts, protect balances under concurrent issues, and reconcile quantities and costs against transactions. |
| P7 | Maintenance, warranty, loss, disposal and depreciation | P4, P5, P6 | Verify movements and availability transitions, audit each lifecycle event, and preserve the accounting basis of depreciation reports. |
| P8 | Protected reporting and analytics | P3–P7 | Compare full-screen reports, dashboard totals and exports against persisted history across dates and currencies. |
| P9 | Integrated testing and private release | P1–P8 | Verify upgrades, HTTPS, access boundaries, backups and restores, and rollback. Obtain release approval. |

Start the stock ledger extensions needed by P5 within P4. Begin isolated infrastructure and integration testing alongside the relevant workflow while retaining P9 as the release gate.
