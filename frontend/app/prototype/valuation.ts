import { balances, type Entry, type Item, type Workspace } from "./model";

export type UnitCost = { currency: string; minor: bigint; source: "Receipt" | "Item" };
export type ValuationRow = { item: Item; stock: ReturnType<typeof balances>; cost?: UnitCost };

function costPair(value: string | undefined, currency: string | undefined, source: UnitCost["source"]): UnitCost | undefined {
  const amount = value?.trim();
  const code = currency?.trim().toUpperCase();
  if (!amount || !code || !/^[A-Z]{3}$/.test(code) || !/^\d{1,8}(\.\d{1,2})?$/.test(amount)) return undefined;
  const [major, fraction = ""] = amount.split(".");
  return { minor: BigInt(major) * 100n + BigInt(fraction.padEnd(2, "0")), currency: code, source };
}

export function referenceCost(item: Item, entries: Entry[]) {
  let latestDate = "";
  let latestCost: UnitCost | undefined;
  for (const entry of entries) {
    if (entry.action !== "inward" || entry.itemId !== item.id || entry.date < latestDate) continue;
    const cost = costPair(entry.details?.fields.unitCost, entry.details?.fields.currency, "Receipt");
    if (cost) {
      latestDate = entry.date;
      latestCost = cost;
    }
  }
  return latestCost ?? costPair(item.details?.fields.purchasePrice, item.details?.fields.currency, "Item");
}

export function inventoryValuation(workspace: Workspace): ValuationRow[] {
  const activity = new Map<string, Entry[]>();
  for (const entry of workspace.entries) {
    const group = activity.get(entry.itemId);
    if (group) group.push(entry);
    else activity.set(entry.itemId, [entry]);
  }
  return workspace.items.map((item) => {
    const entries = activity.get(item.id) ?? [];
    return { item, stock: balances(item, entries), cost: referenceCost(item, entries) };
  });
}

export function reportStockState(item: Item, stock: ValuationRow["stock"]) {
  const low = item.minimum > 0 && stock.available <= item.minimum;
  const label = item.archived ? "Archived" : low ? "Low stock" : stock.available > 0 ? "Available" : "Unavailable";
  const statuses = [label];
  if (stock.assigned > 0) statuses.push("Assigned");
  if (stock.damaged > 0) statuses.push("Damaged");
  if (stock.repair > 0) statuses.push("Under repair");
  return { label, statuses, low };
}

export function quantityValue(cost: UnitCost, quantity: number) {
  return cost.minor * BigInt(quantity);
}

function decimalAmount(minor: bigint, group = false) {
  const magnitude = minor < 0n ? -minor : minor;
  const whole = group ? new Intl.NumberFormat("en").format(magnitude / 100n) : (magnitude / 100n).toString();
  return (minor < 0n ? "-" : "") + whole + "." + (magnitude % 100n).toString().padStart(2, "0");
}

export function moneyLabel(minor: bigint, currency: string) {
  return currency + " " + decimalAmount(minor, true);
}

export function reportAmount(minor: bigint) {
  const safeLimit = BigInt(Number.MAX_SAFE_INTEGER);
  return minor >= -safeLimit && minor <= safeLimit ? Number(minor) / 100 : decimalAmount(minor);
}

export function valueSummary(rows: ValuationRow[]) {
  const totals = new Map<string, { total: bigint; assets: bigint; consumables: bigint; quantity: number }>();
  let unpricedUnits = 0;
  for (const { item, stock, cost } of rows) {
    if (stock.total < 1) continue;
    if (!cost) {
      unpricedUnits += stock.total;
      continue;
    }
    const amount = quantityValue(cost, stock.total);
    const total = totals.get(cost.currency) ?? { total: 0n, assets: 0n, consumables: 0n, quantity: 0 };
    total.total += amount;
    total.quantity += stock.total;
    if (item.kind === "Fixed asset") total.assets += amount;
    else total.consumables += amount;
    totals.set(cost.currency, total);
  }
  return { totals, unpricedUnits };
}
