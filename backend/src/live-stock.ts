import { sql } from "drizzle-orm";
import { schema } from "@xyric-sphere/db";
import type { Transaction } from "./live-access.js";

const stock = schema.stockMovements;
export const availableDelta = sql`case
  when ${stock.kind} in ('receipt', 'return_good', 'maintenance_in') then ${stock.quantity}
  when ${stock.kind} in ('consumable_issue', 'asset_assignment', 'maintenance_out', 'asset_missing_out', 'asset_disposed_out') then -${stock.quantity}
  else 0 end`;
export const heldDelta = sql`case
  when ${stock.kind} in ('receipt', 'asset_recovered') then ${stock.quantity}
  when ${stock.kind} in ('consumable_issue', 'return_missing', 'return_lost', 'asset_missing_out', 'asset_missing_held', 'asset_disposed_out', 'asset_disposed_held') then -${stock.quantity}
  else 0 end`;

export async function availableFromDate(tx: Transaction, organizationId: string, itemId: string, date: string) {
  const result = await tx.execute<{ balance: string }>(sql`
    with daily as (
      select ${stock.postingDate} as day, sum(${availableDelta}) as units
      from ${stock}
      where ${stock.organizationId} = ${organizationId} and ${stock.itemId} = ${itemId}
      group by ${stock.postingDate}
      union all select ${date}::date, 0
    ), timeline as (
      select day, sum(sum(units)) over (order by day) as balance from daily group by day
    )
    select coalesce(min(balance), 0)::text as balance from timeline where day >= ${date}::date
  `);
  return Number(result.rows[0].balance);
}

export const linkedToWorkflow = sql`(
  exists(select 1 from asset_handover_lines as line
    where line."organizationId" = "stock_movements"."organizationId" and line."movementId" = "stock_movements"."id")
  or exists(select 1 from asset_returns as returned
    where returned."organizationId" = "stock_movements"."organizationId" and returned."movementId" = "stock_movements"."id")
  or exists(select 1 from asset_lifecycle_events as event
    where event."organizationId" = "stock_movements"."organizationId" and event."movementId" = "stock_movements"."id")
  or exists(select 1 from goods_receipt_lines as received
    where received."organizationId" = "stock_movements"."organizationId" and received."movementId" = "stock_movements"."id")
)`.mapWith(Boolean);
