# XyricSphere database design

## Current schema

The source of truth is [schema.ts](../database/src/schema.ts) and [Drizzle migrations](../database/migrations). Twenty-six tables serve the shared workspace. Migration 0004 created the organization, branch, location, and role tables and assigned existing records to Default Organization without rewriting ledger or audit records. Migration 0005 added departments, designations, employees and append-only employee history. Migration 0006 added individual assets linked to scoped receipt and item records. Migration 0007 added handovers, handover lines, returns, and serialized custody states. Migration 0008 added suppliers, purchase requests, purchase orders, and goods receipts with their lines. Migration 0009 added immutable lifecycle events for individual serialized assets.

```mermaid
erDiagram
  INVENTORY_CATEGORIES o|--o{ INVENTORY_CATEGORIES : parent
  INVENTORY_CATEGORIES ||--o{ INVENTORY_ITEMS : classifies
  INVENTORY_ITEMS ||--o{ STOCK_MOVEMENTS : records
  INVENTORY_ITEMS ||--o{ INDIVIDUAL_ASSETS : identifies
  STOCK_MOVEMENTS ||--o{ INDIVIDUAL_ASSETS : registers
  INDIVIDUAL_ASSETS ||--o{ ASSET_LIFECYCLE_EVENTS : records
  STOCK_MOVEMENTS o|--o| ASSET_LIFECYCLE_EVENTS : posts
  ASSET_LIFECYCLE_EVENTS o|--o{ MEDIA_ATTACHMENTS : owns
  INDIVIDUAL_ASSETS o|--o{ MEDIA_ATTACHMENTS : owns
  EMPLOYEES ||--o{ ASSET_HANDOVERS : receives
  ASSET_HANDOVERS ||--|{ ASSET_HANDOVER_LINES : contains
  INDIVIDUAL_ASSETS o|--o{ ASSET_HANDOVER_LINES : assigns
  ASSET_HANDOVER_LINES ||--o{ ASSET_RETURNS : receives
  STOCK_MOVEMENTS ||--o| ASSET_HANDOVER_LINES : posts
  STOCK_MOVEMENTS ||--o| ASSET_RETURNS : posts
  SUPPLIERS ||--o{ PURCHASE_ORDERS : fulfills
  PURCHASE_REQUESTS ||--|{ PURCHASE_REQUEST_LINES : specifies
  PURCHASE_REQUESTS ||--o| PURCHASE_ORDERS : authorizes
  PURCHASE_ORDERS ||--|{ PURCHASE_ORDER_LINES : contains
  PURCHASE_ORDERS ||--o{ GOODS_RECEIPTS : receives
  GOODS_RECEIPTS ||--|{ GOODS_RECEIPT_LINES : contains
  PURCHASE_ORDER_LINES ||--o{ GOODS_RECEIPT_LINES : reconciles
  STOCK_MOVEMENTS ||--o| GOODS_RECEIPT_LINES : posts
  GOODS_RECEIPTS o|--o{ MEDIA_ATTACHMENTS : owns
  ACCOUNTS ||--o{ STOCK_MOVEMENTS : posts
  ACCOUNTS ||--o{ AUDIT_EVENTS : acts
  ACCOUNTS ||--o{ MEDIA_ATTACHMENTS : uploads
  INVENTORY_ITEMS o|--o{ MEDIA_ATTACHMENTS : owns
  STOCK_MOVEMENTS o|--o{ MEDIA_ATTACHMENTS : owns
```

Each attachment references exactly one item, stock movement, serialized asset, handover, return, goods receipt, or lifecycle event. Asset codes and serial numbers are unique within an organization. The stock ledger has positive quantities, an organization-scoped idempotency key, item and actor references, and a posting date. Receipts and issues use direction from their movement kind. Item codes are unique within an organization and account emails are unique across the installation. Category names are unique within their scoped parent, with a separate unique rule for main categories. Organization-aware foreign keys constrain category parents, inventory items, item and actor references for stock movements, media parents, audit actors, and account roles.

Employee edits use a revision check and write employment history and the audit event in the same transaction. Scoped foreign keys preserve employee relationships. Archived master records and profiles retain their codes and relationships. Profile revisions capture the historical labels for the department, designation and location, plus employment status and joining date.

A scoped partial unique index permits one open assignment per serialized asset. Posting locks catalogue rows in order and commits all ledger entries, custody changes, and audit events together. Handovers and returns preserve history. Only the closing timestamp of an open handover line can change. The available balance and total held stock use separate ledger projections.

Each approved request may produce one order. Orders retain the supplier name, currency, and agreed unit prices. Goods receipt lines link ordered items to immutable stock movements. Posting commits ledger entries, asset registrations, audit events and order status together. Received totals remain visible after early closure.

Lifecycle events preserve prior and resulting custody, date, actor, warranty snapshot, and optional service costs. Stock-affecting events reference their scoped immutable ledger movement. Each asset can have one depreciation basis from its priced receipt.

## Target ERD

Logical names below describe the destination. Retain existing table names and migration continuity when evolving them.

```mermaid
erDiagram
  ORGANIZATION ||--o{ BRANCH : owns
  BRANCH ||--o{ LOCATION : contains
  ORGANIZATION ||--o{ SYSTEM_SETTING : defines
  ORGANIZATION ||--o{ DEPARTMENT : owns
  ORGANIZATION ||--o{ DESIGNATION : defines
  DEPARTMENT ||--o{ EMPLOYEE : groups
  DESIGNATION ||--o{ EMPLOYEE : classifies
  LOCATION ||--o{ EMPLOYEE : based_at
  ORGANIZATION ||--o{ MEMBERSHIP : employs
  USER_ACCOUNT ||--o{ MEMBERSHIP : joins
  MEMBERSHIP ||--o{ ROLE_GRANT : receives
  ORGANIZATION ||--o{ ROLE : defines
  ROLE ||--o{ ROLE_GRANT : grants
  ROLE ||--o{ ROLE_PERMISSION : allows
  PERMISSION ||--o{ ROLE_PERMISSION : assigned
  ORGANIZATION ||--o{ CATEGORY : owns
  CATEGORY o|--o{ CATEGORY : parent
  CATEGORY ||--o{ ITEM : classifies
  ITEM ||--o{ INDIVIDUAL_ASSET : identifies
  LOCATION ||--o{ INDIVIDUAL_ASSET : stores
  EMPLOYEE ||--o{ ASSET_ASSIGNMENT : receives
  ASSET_ASSIGNMENT ||--|{ ASSIGNMENT_DETAIL : contains
  ITEM ||--o{ ASSIGNMENT_DETAIL : specifies
  INDIVIDUAL_ASSET o|--o{ ASSIGNMENT_DETAIL : serialized_unit
  ASSIGNMENT_DETAIL ||--o{ ASSET_RETURN : returned_in
  ORGANIZATION ||--o{ SUPPLIER : registers
  ORGANIZATION ||--o{ PURCHASE_REQUEST : owns
  PURCHASE_REQUEST ||--|{ REQUEST_LINE : contains
  PURCHASE_ORDER ||--|{ ORDER_LINE : contains
  SUPPLIER ||--o{ PURCHASE_ORDER : supplies
  REQUEST_LINE o|--o{ ORDER_LINE : fulfilled_by
  PURCHASE_ORDER ||--o{ GOODS_RECEIPT : receives
  GOODS_RECEIPT ||--|{ RECEIPT_LINE : contains
  ORDER_LINE ||--o{ RECEIPT_LINE : received_against
  ITEM ||--o{ STOCK_TRANSACTION : moves
  LOCATION ||--o{ STOCK_TRANSACTION : records
  INDIVIDUAL_ASSET ||--o{ MAINTENANCE_RECORD : serviced
  INDIVIDUAL_ASSET ||--o{ DEPRECIATION_RECORD : valued
  MEMBERSHIP ||--o{ AUDIT_EVENT : records
  MEMBERSHIP ||--o{ MEDIA_ATTACHMENT : uploads
```

## Integrity and migration decisions

- Seed an organization for existing data, add scoped keys and backfill in stages, then enforce organization-aware foreign keys, uniqueness and indexes. Compare per-organization counts and reconcile balances before enforcement. Validate access in services even when relationships are constrained in the database.
- Keep stable item and employee codes and unique serialized identities in their approved scope. Use a constrained active assignment representation for individual assets. Lock the relevant asset or stock balance during posting, with a deterministic lock order across lines.
- Add movement references to the authored receipt, issue, assignment, return or lifecycle change. Change availability, append movements, and record audit events atomically. Scope idempotency keys and detect payload conflicts on replay. Correct postings through explicit reversing or adjustment entries.
- Index organization and branch filters, item and location movement history, open employee assignments, and posting dates. Reconcile any derived balance to the ledger. Use minor currency units and preserve the costing basis and missing-price state.
- Extend attachment foreign keys with supported parent types as their workflows go live. Check organization scope on each parent. Retain private bytes and scoped metadata through backup and restore.
- Archive master records and preserve stock, audit, assignment, return and lifecycle history. Add migrations forward, with both fresh and preceding-release upgrade tests.
