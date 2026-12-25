import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

type Row = Record<string, any>

/** Columns with an index in the archive. */
type Key = "order_id" | "payment_id" | "transaction_id" | "user_id"

export type TimelineEntry = {
  at: string
  type: string
  by: string | null
  text: string
}

export type PaymentAttempt = {
  id: string
  gateway: string
  status: string
  reference: string
  amount: number
  at: string
  steps: { at: string; kind: string; amount: number; ok: boolean; message: string }[]
}

export type OrderArchive = {
  timeline: TimelineEntry[]
  payments: PaymentAttempt[]
  invoices: { number: string; at: string }[]
  discounts: { name: string; reason: string; amount: number }[]
}

export type CustomerArchive = {
  note: string
  joined_at: string | null
  last_login: string | null
}

const text = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : ""

const reader = (container: MedusaContainer) => {
  const pg: any = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const records = (table: string) =>
    pg("saleor_archive_record").where({ table }).whereNull("deleted_at")
  return {
    async by(table: string, key: Key, values: string[]): Promise<Row[]> {
      return values.length
        ? records(table).whereRaw(`data->>'${key}' = ANY(?)`, [values]).pluck("data")
        : []
    },
    async byId(table: string, ids: string[]): Promise<Row[]> {
      return ids.length ? records(table).whereIn("row_id", ids).pluck("data") : []
    },
  }
}

const byDate = <T extends { at: string }>(items: T[]) =>
  items.sort((a, b) => a.at.localeCompare(b.at))

/** The words in an event: the note itself, or its plain values. */
function eventText(parameters: unknown): string {
  if (!parameters || typeof parameters !== "object") {
    return text(parameters)
  }
  const values = parameters as Row
  return (
    text(values.message) ||
    Object.entries(values)
      .filter(([key, v]) => text(v) && !/(^|_)(id|pk)$/.test(key))
      .map(([key, v]) => `${key.replace(/_/g, " ")}: ${text(v)}`)
      .join(", ")
  )
}

/** What Saleor recorded about an order beyond what Medusa shows. */
export async function orderArchive(
  container: MedusaContainer,
  saleorId: string
): Promise<OrderArchive> {
  const archive = reader(container)
  const of = (table: string) => archive.by(table, "order_id", [saleorId])
  const [events, payments, items, invoices, discounts] = await Promise.all([
    of("order_orderevent"),
    of("payment_payment"),
    of("payment_transactionitem"),
    of("invoice_invoice"),
    of("order_orderdiscount"),
  ])
  const ids = (rows: Row[]) => rows.map((r) => String(r.id))
  const [transactions, itemEvents, staff] = await Promise.all([
    archive.by("payment_transaction", "payment_id", ids(payments)),
    archive.by("payment_transactionevent", "transaction_id", ids(items)),
    archive.byId("account_user", [
      ...new Set(events.flatMap((e) => (e.user_id ? [String(e.user_id)] : []))),
    ]),
  ])
  const names = new Map(
    staff.map((u) => [
      String(u.id),
      [u.first_name, u.last_name].filter(Boolean).join(" ") || text(u.email),
    ])
  )

  return {
    timeline: byDate(
      events.map((e) => ({
        at: text(e.date ?? e.created_at),
        type: text(e.type),
        by: names.get(String(e.user_id)) ?? null,
        text: eventText(e.parameters),
      }))
    ),
    payments: byDate([
      ...payments.map((p) => ({
        id: `payment-${p.id}`,
        gateway: text(p.gateway),
        status: text(p.charge_status),
        reference: text(p.psp_reference),
        amount: Number(p.total ?? p.captured_amount ?? 0),
        at: text(p.created_at ?? p.created),
        steps: byDate(
          transactions
            .filter((t) => String(t.payment_id) === String(p.id))
            .map((t) => ({
              at: text(t.created_at ?? t.created),
              kind: text(t.kind),
              amount: Number(t.amount ?? 0),
              ok: !!t.is_success,
              message: text(t.error),
            }))
        ),
      })),
      ...items.map((t) => ({
        id: `transaction-${t.id}`,
        gateway: text(t.name) || text(t.app_identifier),
        status: text(t.status),
        reference: text(t.psp_reference ?? t.reference),
        amount: Number(t.charged_value ?? 0),
        at: text(t.created_at),
        steps: byDate(
          itemEvents
            .filter((e) => String(e.transaction_id) === String(t.id))
            .map((e) => ({
              at: text(e.created_at),
              kind: text(e.type) || text(e.status),
              amount: Number(e.amount_value ?? 0),
              ok: !/fail/i.test(`${text(e.type)} ${text(e.status)}`),
              message: text(e.message),
            }))
        ),
      })),
    ]),
    invoices: byDate(
      invoices.map((i) => ({
        number: text(i.number),
        at: text(i.created_at ?? i.created),
      }))
    ),
    discounts: discounts.map((d) => ({
      name: text(d.name) || text(d.translated_name) || text(d.type),
      reason: text(d.reason),
      amount: Number(d.amount_value ?? d.value ?? 0),
    })),
  }
}

export async function customerArchive(
  container: MedusaContainer,
  saleorId: string
): Promise<CustomerArchive | null> {
  const [user] = await reader(container).byId("account_user", [saleorId])
  return user
    ? {
        note: text(user.note),
        joined_at: text(user.date_joined) || null,
        last_login: text(user.last_login) || null,
      }
    : null
}

export async function archivedTables(
  container: MedusaContainer
): Promise<{ table: string; rows: number }[]> {
  const pg: any = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  return pg("saleor_archive_record")
    .whereNull("deleted_at")
    .groupBy("table")
    .orderBy("table")
    .select("table", pg.raw("count(*)::int AS rows"))
}

export const PAGE_SIZE = 50

export async function archivedRows(
  container: MedusaContainer,
  table: string,
  search: string,
  offset: number
): Promise<{ count: number; rows: { id: string; data: Row }[] }> {
  const pg: any = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const matching = () => {
    const query = pg("saleor_archive_record").where({ table }).whereNull("deleted_at")
    return search
      ? query.whereRaw("data::text ILIKE ?", [`%${search.replace(/[\\%_]/g, "\\$&")}%`])
      : query
  }
  const [[{ count }], rows] = await Promise.all([
    matching().select(pg.raw("count(*)::int AS count")),
    matching()
      // Newest first: by date where a row has one, or else by number.
      .orderByRaw(
        "coalesce(data->>'created_at', data->>'created', data->>'date', '') DESC, length(row_id) DESC, row_id DESC"
      )
      .limit(PAGE_SIZE)
      .offset(offset)
      .select("row_id AS id", "data"),
  ])
  return { count, rows }
}
