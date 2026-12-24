import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { Conflict, type Database } from "./live-access.js";
import { availableDelta, heldDelta } from "./live-stock.js";

export const reportDefinitions = {
  balances: { label: "Stock balance report", snapshot: true },
  inventory: { label: "Complete inventory register", snapshot: true },
  valuation: { label: "Inventory value and quantity", snapshot: true },
  value: { label: "Value by main category", snapshot: true },
  subcategoryValue: { label: "Value by subcategory", snapshot: true },
  available: { label: "Available stock", snapshot: true },
  quantity: { label: "Quantity by category and subcategory", snapshot: true },
  low: { label: "Low stock", snapshot: true },
  employee: { label: "Employee asset allocation", snapshot: true, assignment: true },
  employeeValue: { label: "Employee inventory value", snapshot: true, assignment: true },
  department: { label: "Department asset allocation", snapshot: true, assignment: true },
  clearance: { label: "Employee clearance", snapshot: true, assignment: true },
  damaged: { label: "Damaged equipment", snapshot: false },
  missing: { label: "Missing and lost equipment", snapshot: false },
  maintenance: { label: "Asset maintenance", snapshot: false },
  purchases: { label: "Asset and stock purchase history", snapshot: false },
  consumption: { label: "Consumable issuance", snapshot: false },
  handovers: { label: "Assignment and return history", snapshot: false, assignment: true },
  depreciation: { label: "Asset depreciation", snapshot: true },
} satisfies Record<string, { label: string; snapshot: boolean; assignment?: boolean }>;
type Report = keyof typeof reportDefinitions;
export const reportKey = z.enum(Object.keys(reportDefinitions) as [Report, ...Report[]]);
export const reportFilters = z.object({
  from: z.iso.date().optional(), through: z.iso.date(), page: z.coerce.number().int().min(1).max(1000).default(1),
  main: z.uuid().optional(), sub: z.uuid().optional(), search: z.string().trim().max(120).optional(),
  format: z.enum(["json", "csv"]).default("json"),
}).strict().refine(({ from, through }) => !from || from <= through);

type Query = z.infer<typeof reportFilters>;
type ReportRow = {
  dated: string | null; code: string | null; item: string | null; party: string | null; state: string | null;
  quantity: string; amount: string | null; currency: string | null; detail: string | null;
};
const headers = ["Date", "Code", "Item or category", "Employee, department or source", "Status", "Quantity", "Amount in minor units", "Currency", "Details"];
function csvCell(value: string | null) {
  if (value === null) return '""';
  const sanitized = /^[\s]*[=+\-@]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + sanitized.replaceAll('"', '""') + '"';
}

function projection(report: Report, org: string, query: Query, access: { procurement: boolean; assignments: boolean }): SQL {
  const through = query.through;
  const from = query.from ?? "0001-01-01";
  switch (report) {
    case "balances":
    case "valuation":
    case "inventory":
    case "available":
    case "low":
      return sql`select ${through}::date as dated, c.code, c.name as item, c.path as party, c.kind::text as state,
        ${report === "valuation" ? sql`b.held` : sql`b.available`} as quantity, b.held * b.unit_cost as amount, b.currency,
        ${report === "balances" ? sql`concat('Received ', b.received, ' / Held ', b.held, ' / Unavailable ', b.held - b.available)` :
          report === "valuation" ? sql`concat('Available ', b.available, ' / Unit price in minor units ', coalesce(b.unit_cost::text, 'Unpriced'))` :
          sql`concat('Held ', b.held, ' / Minimum ', c."minimumStock")`} as detail
        from catalogue c join balances b on b.id = c.id
        where (c."archivedAt" is null or c."archivedAt"::date > ${through}::date)
        and (c."createdAt"::date <= ${through}::date or b.has_entries)
        ${report === "available" ? sql`and b.available > 0` : sql``}
        ${report === "low" ? sql`and c."minimumStock" > 0 and b.available <= c."minimumStock"` : sql``}`;
    case "subcategoryValue":
    case "value":
    case "quantity":
      return sql`select ${through}::date as dated, null::text as code, ${report === "value" ? sql`c.main_name` : sql`c.path`} as item,
        null::text as party, c.kind::text as state, sum(b.held) as quantity, sum(b.unit_cost * b.held) as amount,
        b.currency, concat(count(*) filter (where b.currency is null and b.held > 0), ' unpriced items') as detail
        from catalogue c join balances b on b.id = c.id
        where b.has_entries or c."createdAt"::date <= ${through}::date
        group by ${report === "value" ? sql`c.main_name` : sql`c.path`}, c.kind, b.currency`;
    case "employeeValue":
    case "employee":
    case "department":
    case "clearance":
      return sql`select h."postingDate" as dated, h.code, l."itemName" as item,
        ${report === "department" ? sql`h."departmentName"` : sql`h."employeeName"`} as party,
        case when (l.quantity - rr.qty) > 0 then 'Outstanding' else 'Exception recorded' end as state,
        (l.quantity - rr.qty) as quantity,
        ${report === "employeeValue" ? sql`(l.quantity - rr.qty) * b.unit_cost as amount, b.currency` : sql`null::numeric as amount, null::text as currency`},
        concat_ws(' · ', h."employeeCode", h."departmentName", a.code, 'Issued ' || l.quantity, rr.exceptions) as detail
        from asset_handovers h join asset_handover_lines l on l."organizationId" = h."organizationId" and l."handoverId" = h.id
        join catalogue c on c.id = l."itemId"
        ${report === "employeeValue" ? sql`join balances b on b.id = c.id` : sql``}
        left join individual_assets a on a."organizationId" = h."organizationId" and a.id = l."assetId"
        left join lateral (select coalesce(sum(r.quantity),0) as qty,
          string_agg(r.condition::text || ' (' || r.quantity || ')', ', ' order by r."postingDate", r.id)
            filter (where r.condition in ('missing','lost')) as exceptions
          from asset_returns r where r."organizationId" = h."organizationId" and r."lineId" = l.id and r."postingDate" <= ${through}::date) rr on true
        where h."organizationId" = ${org} and h."postingDate" <= ${through}::date and l."movementId" is not null
          and c.kind = 'fixed_asset' and ((l.quantity - rr.qty) > 0 ${report === "clearance" ? sql`or rr.exceptions is not null` : sql``})`;
    case "handovers":
      return sql`select h."postingDate" as dated, h.code, l."itemName" as item, h."employeeName" as party,
        'Handover'::text as state, l.quantity::bigint, null::numeric as amount, null::text as currency, h."departmentName" as detail
        from asset_handovers h join asset_handover_lines l on l."organizationId" = h."organizationId" and l."handoverId" = h.id
        join catalogue c on c.id = l."itemId"
        where h."organizationId" = ${org} and h."postingDate" between ${from}::date and ${through}::date
        union all
        select r."postingDate", r.code, l."itemName", h."employeeName", r.condition::text, r.quantity,
          null::numeric, null::text, h.code || ' · ' || coalesce(r.notes, '')
        from asset_returns r join asset_handover_lines l on l."organizationId" = r."organizationId" and l.id = r."lineId"
        join asset_handovers h on h."organizationId" = l."organizationId" and h.id = l."handoverId"
        join catalogue c on c.id = l."itemId" where r."organizationId" = ${org} and r."postingDate" between ${from}::date and ${through}::date`;
    case "damaged":
    case "missing":
    case "maintenance":
      return sql`select e."postingDate" as dated, e.code, c.name as item, a.code as party, e.action::text as state,
        1::bigint as quantity, e."amountMinor"::numeric as amount, e.currency, concat_ws(' · ', e.provider, e.notes) as detail
        from asset_lifecycle_events e join catalogue c on c.id = e."itemId"
        join individual_assets a on a."organizationId" = e."organizationId" and a.id = e."assetId"
        where e."organizationId" = ${org} and e."postingDate" between ${from}::date and ${through}::date and
          ${report === "missing" ? sql`e.action in ('missing','recovered','lost')` :
            report === "damaged" ? sql`e.action in ('unrepairable','recovered')` : sql`e.action in ('reported','inspection','repair','repaired','unrepairable')`}
        union all
        select r."postingDate", r.code, c.name, a.code, r.condition::text, r.quantity, null::numeric, null::text, r.notes
        from asset_returns r join asset_handover_lines l on l."organizationId" = r."organizationId" and l.id = r."lineId"
        join catalogue c on c.id = l."itemId" left join individual_assets a on a."organizationId" = l."organizationId" and a.id = l."assetId"
        where r."organizationId" = ${org} and r."postingDate" between ${from}::date and ${through}::date and
          ${report === "missing" ? sql`r.condition in ('missing','lost')` : report === "damaged" ? sql`r.condition = 'damaged'` : sql`r.condition = 'under_repair'`}`;
    case "purchases":
    case "consumption":
      return sql`select m."postingDate" as dated, m.reference as code, c.name as item,
        ${report === "purchases" && access.procurement ? sql`coalesce(po."supplierName", m."supplierReference")` : report === "consumption" && access.assignments ? sql`h."employeeName"` : sql`null::text`} as party,
        m.kind::text as state, m.quantity::bigint, (m."unitCostMinor"::numeric * m.quantity) as amount, m.currency,
        ${report === "purchases" && access.procurement ? sql`concat_ws(' · ', po.code, e."documentReference", c.path)` : report === "consumption" && access.assignments ? sql`concat_ws(' · ', h."departmentName", c.path)` : sql`c.path`} as detail
        from stock_movements m join catalogue c on c.id = m."itemId"
        left join goods_receipt_lines g on g."organizationId" = m."organizationId" and g."movementId" = m.id
        left join goods_receipts e on e."organizationId" = g."organizationId" and e.id = g."receiptId"
        left join purchase_orders po on po."organizationId" = e."organizationId" and po.id = e."orderId"
        left join asset_handover_lines l on l."organizationId" = m."organizationId" and l."movementId" = m.id
        left join asset_handovers h on h."organizationId" = l."organizationId" and h.id = l."handoverId"
        where m."organizationId" = ${org} and m."postingDate" between ${from}::date and ${through}::date
          and m.kind = ${report === "purchases" ? "receipt" : "consumable_issue"}::stock_movement_kind`;
    case "depreciation":
      return sql`select b."postingDate" as dated, a.code, c.name as item, a."serialNumber" as party,
        case when stopped.day <= ${through}::date then 'Stopped' else 'Active' end as state,
        1::bigint as quantity,
        b."inventoryBasisMinor" - floor((b."inventoryBasisMinor" - b."residualMinor")::numeric * least(b."usefulLifeMonths",
          greatest(0, extract(year from elapsed.span) * 12 + extract(month from elapsed.span))) / b."usefulLifeMonths") as amount,
        b.currency, concat('Book value · Cost ', b."inventoryBasisMinor", ' · Residual ', b."residualMinor", ' · ', b."usefulLifeMonths", ' months') as detail
        from asset_lifecycle_events b join catalogue c on c.id = b."itemId"
        join individual_assets a on a."organizationId" = b."organizationId" and a.id = b."assetId"
        left join lateral (
          select min(t.day) as day from (
            select e."postingDate" as day from asset_lifecycle_events e
            where e."organizationId" = b."organizationId" and e."assetId" = b."assetId" and e.action in ('disposed','lost')
            union all
            select r."postingDate" from asset_returns r join asset_handover_lines l on l."organizationId" = r."organizationId" and l.id = r."lineId"
            where r."organizationId" = b."organizationId" and l."assetId" = b."assetId" and r.condition = 'lost'
          ) t
        ) stopped on true
        cross join lateral (select age(least(${through}::date, stopped.day), b."postingDate") as span) elapsed
        where b."organizationId" = ${org} and b.action = 'depreciation_basis' and b."postingDate" <= ${through}::date`;
  }
}

export async function sharedReport(db: Database, organizationId: string, report: Report, query: Query, access: { procurement: boolean; assignments: boolean }) {
  const limit = query.format === "csv" ? 10000 : 40;
  const offset = query.format === "csv" ? 0 : (query.page - 1) * limit;
  const source = projection(report, organizationId, query, access);
  const terms = query.search?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  const filters = terms.map((term) => sql`strpos(lower(concat_ws(' ', code, item, party, state, detail)), ${term}) > 0`);
  const inventorySnapshot = ["balances", "inventory", "available", "low", "quantity", "valuation", "value", "subcategoryValue", "employeeValue"].includes(report);
  const data = await db.execute<{ rows: ReportRow[]; count: number; totals: { currency: string; amount: string }[]; units: string }>(sql`
    with catalogue as (
      select i.*, concat_ws(' / ', parent.name, cat.name) as path, coalesce(parent.name, cat.name) as main_name
      from inventory_items i join inventory_categories cat on cat."organizationId" = i."organizationId" and cat.id = i."categoryId"
      left join inventory_categories parent on parent."organizationId" = cat."organizationId" and parent.id = cat."parentId"
      where i."organizationId" = ${organizationId}
        ${query.main ? sql`and coalesce(cat."parentId", cat.id) = ${query.main}` : sql``}
        ${query.sub ? sql`and cat.id = ${query.sub} and cat."parentId" is not null` : sql``}
    ),
    balances as (
      ${inventorySnapshot ? sql`select c.id, totals.available, totals.held, totals.received, totals.has_entries,
        coalesce(priced."unitCostMinor", c."unitCostMinor") as unit_cost, coalesce(priced.currency, c.currency) as currency
        from catalogue c
        left join lateral (
          select coalesce(sum(${availableDelta}),0) as available, coalesce(sum(${heldDelta}),0) as held,
            coalesce(sum(quantity) filter (where kind = 'receipt'),0) as received, count(*) > 0 as has_entries
          from stock_movements where "organizationId" = c."organizationId" and "itemId" = c.id and "postingDate" <= ${query.through}::date
        ) totals on true
        left join lateral (
          select m."unitCostMinor", m.currency from stock_movements m
          where m."organizationId" = c."organizationId" and m."itemId" = c.id and m.kind = 'receipt' and m."unitCostMinor" is not null and m."postingDate" <= ${query.through}::date
          order by m."postingDate" desc, m."createdAt" desc, m.id desc limit 1
        ) priced on true` : sql`select 1`}
    ),
    source as (${source}),
    matching as (select * from source ${filters.length ? sql`where ${sql.join(filters, sql` and `)}` : sql``}),
    page as (
      select dated, code, item, party, state, quantity::text, amount::text, currency, detail
      from matching order by dated desc, code, item, party, state, amount, detail limit ${limit} offset ${offset}
    )
    select coalesce((select json_agg(page) from page), '[]') as rows, (select count(*)::int from matching) as count,
      (select coalesce(sum(quantity),0)::text from matching) as units,
      coalesce((select json_agg(t order by currency) from
        (select currency, sum(amount)::text as amount from matching where currency is not null and amount is not null group by currency) t), '[]') as totals
  `);
  const result = data.rows[0];
  if (query.format === "json") return { ...result, headers, page: query.page, hasMore: offset + limit < result.count };
  if (result.count > limit) throw new Conflict("Narrow the filters before exporting more than 10,000 rows.");
  const rows = result.rows.map((row) => [row.dated, row.code, row.item, row.party, row.state, row.quantity, row.amount, row.currency, row.detail]
    .map(csvCell).join(","));
  return [headers.map(csvCell).join(","), ...rows].join("\r\n") + "\r\n";
}
