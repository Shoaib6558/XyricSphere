import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { schema } from "@xyric-sphere/db";
import { z } from "zod";
import { RecordUnavailable, type Database, type Transaction } from "./live-access.js";

const { assetHandovers: handovers, assetHandoverLines: lines, assetReturns: returns, employees, departments, accounts, individualAssets: assets } = schema;
const pageNumber = z.coerce.number().int().min(1).max(1000).default(1);
export const employeePickerFilters = z.object({ page: pageNumber, search: z.string().trim().max(120).optional() });
export const handoverFilters = employeePickerFilters.extend({ employeeId: z.uuid().optional(), open: z.enum(["true", "false"]).optional() });
const pageSize = 25;

function matches(search: string | undefined, fields: ReturnType<typeof sql>) {
  return (search?.toLowerCase().split(/\s+/).filter(Boolean) ?? []).map((word) => sql`strpos(lower(${fields}), ${word}) > 0`);
}

export async function hasOutstandingEquipment(tx: Transaction, organizationId: string, employeeId: string) {
  const [line] = await tx.select({ id: lines.id }).from(lines)
    .innerJoin(handovers, and(eq(handovers.organizationId, organizationId), eq(handovers.id, lines.handoverId)))
    .where(and(eq(lines.organizationId, organizationId), eq(handovers.employeeId, employeeId), eq(lines.returnable, true), isNull(lines.closedAt))).limit(1);
  return Boolean(line);
}

export function liveHandovers(db: Database, organizationId: string) {
  const scoped = eq(handovers.organizationId, organizationId);
  const lineScope = eq(lines.organizationId, organizationId);
  const returnScope = eq(returns.organizationId, organizationId);

  function lineRecords() {
    const returned = sql<number>`coalesce(sum(${returns.quantity}), 0)`.mapWith(Number);
    return db.select({
      id: lines.id, position: lines.position, itemId: lines.itemId, itemCode: lines.itemCode, itemName: lines.itemName,
      quantity: lines.quantity, condition: lines.condition, returnable: lines.returnable, returned,
      handoverId: handovers.id, handoverCode: handovers.code, postingDate: handovers.postingDate,
      expectedReturnDate: handovers.expectedReturnDate, assetCode: assets.code, serialNumber: assets.serialNumber,
    }).from(lines)
      .innerJoin(handovers, and(scoped, eq(handovers.id, lines.handoverId)))
      .leftJoin(assets, and(eq(assets.organizationId, organizationId), eq(assets.id, lines.assetId)))
      .leftJoin(returns, and(returnScope, eq(returns.lineId, lines.id)));
  }

  function returnRecords() {
    return db.select({
      id: returns.id, code: returns.code, lineId: returns.lineId, postingDate: returns.postingDate, quantity: returns.quantity,
      condition: returns.condition, notes: returns.notes, actor: accounts.displayName, itemName: lines.itemName, itemCode: lines.itemCode,
      assetCode: assets.code, serialNumber: assets.serialNumber, handoverCode: handovers.code,
    }).from(returns)
      .innerJoin(lines, and(lineScope, eq(lines.id, returns.lineId)))
      .innerJoin(handovers, and(scoped, eq(handovers.id, lines.handoverId)))
      .innerJoin(accounts, and(eq(accounts.organizationId, organizationId), eq(accounts.id, returns.actorId)))
      .leftJoin(assets, and(eq(assets.organizationId, organizationId), eq(assets.id, lines.assetId)));
  }

  function lineSummary<T extends { quantity: number; returned: number; returnable: boolean }>(row: T) {
    return { ...row, outstanding: row.returnable ? row.quantity - row.returned : 0 };
  }

  function employeeRecords() {
    return db.select({
      id: employees.id, code: employees.code, name: employees.name, status: employees.status, archivedAt: employees.archivedAt,
      department: departments.name,
    }).from(employees)
      .innerJoin(departments, and(eq(departments.organizationId, organizationId), eq(departments.id, employees.departmentId)));
  }

  return {
    async people(filters: z.infer<typeof employeePickerFilters>) {
      const rows = await employeeRecords().where(and(eq(employees.organizationId, organizationId),
        ...matches(filters.search, sql`concat_ws(' ', ${employees.name}, ${employees.code})`),
      )).orderBy(asc(employees.name), asc(employees.id)).limit(pageSize + 1).offset((filters.page - 1) * pageSize);
      return { rows: rows.slice(0, pageSize), page: filters.page, hasMore: rows.length > pageSize };
    },
    async list(filters: z.infer<typeof handoverFilters>) {
      const open = sql`exists(select 1 from asset_handover_lines as line
        where line."organizationId" = "asset_handovers"."organizationId" and line."handoverId" = "asset_handovers"."id"
          and line.returnable and line."closedAt" is null)`.mapWith(Boolean);
      const rows = await db.select({
        id: handovers.id, code: handovers.code, employeeName: handovers.employeeName, employeeCode: handovers.employeeCode,
        postingDate: handovers.postingDate, expectedReturnDate: handovers.expectedReturnDate, open,
      }).from(handovers).where(and(scoped,
        filters.employeeId ? eq(handovers.employeeId, filters.employeeId) : undefined,
        filters.open === "true" ? open : undefined,
        ...matches(filters.search, sql`concat_ws(' ', ${handovers.code}, ${handovers.employeeName}, ${handovers.employeeCode})`),
      )).orderBy(desc(handovers.postingDate), desc(handovers.createdAt), desc(handovers.id))
        .limit(pageSize + 1).offset((filters.page - 1) * pageSize);
      return { rows: rows.slice(0, pageSize), page: filters.page, hasMore: rows.length > pageSize };
    },
    async detail(id: string) {
      const [entry] = await db.select({
        id: handovers.id, code: handovers.code, employeeId: handovers.employeeId, employeeName: handovers.employeeName,
        employeeCode: handovers.employeeCode, department: handovers.departmentName, designation: handovers.designationName,
        postingDate: handovers.postingDate, expectedReturnDate: handovers.expectedReturnDate, acknowledged: handovers.acknowledged,
        notes: handovers.notes, actor: accounts.displayName,
      }).from(handovers).innerJoin(accounts, and(eq(accounts.organizationId, organizationId), eq(accounts.id, handovers.actorId)))
        .where(and(scoped, eq(handovers.id, id)));
      if (!entry) throw new RecordUnavailable("This handover is unavailable.");
      const [items, received] = await Promise.all([
        lineRecords().where(and(lineScope, eq(lines.handoverId, id))).groupBy(lines.id, handovers.id, assets.id).orderBy(asc(lines.position)),
        returnRecords().where(and(returnScope, eq(lines.handoverId, id))).orderBy(desc(returns.createdAt), desc(returns.id)),
      ]);
      return { ...entry, lines: items.map(lineSummary), returns: received };
    },
    async clearance(employeeId: string) {
      const [employee] = await employeeRecords().where(and(eq(employees.organizationId, organizationId), eq(employees.id, employeeId)));
      if (!employee) throw new RecordUnavailable("This employee is unavailable.");
      const [outstanding, exceptions] = await Promise.all([
        lineRecords().where(and(lineScope, eq(handovers.employeeId, employeeId), eq(lines.returnable, true), isNull(lines.closedAt)))
          .groupBy(lines.id, handovers.id, assets.id).orderBy(asc(handovers.postingDate), asc(lines.position)),
        returnRecords().where(and(returnScope, eq(handovers.employeeId, employeeId), inArray(returns.condition, ["missing", "lost"])))
          .orderBy(desc(returns.postingDate), desc(returns.id)),
      ]);
      return { employee, outstanding: outstanding.map(lineSummary), exceptions };
    },
  };
}
