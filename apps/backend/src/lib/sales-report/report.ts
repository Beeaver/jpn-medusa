import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { SALE_KEY, toPaisa } from "../in-store-sales/shared"
import type { StaffScope } from "../staff-access/access"
import {
  ChannelFigures,
  endOf,
  Figures,
  Period,
  PERIODS_SHOWN,
  SalesReport,
  shiftPeriod,
} from "./shared"

const NO_CHANNEL = "none"

/** Every channel that has or had orders, for owners; else a person's own. */
const CHANNELS = `
  select c.id, c.name from sales_channel c
  where case when :everything then
      exists (select 1 from "order" o where o.sales_channel_id = c.id and o.deleted_at is null)
      or (c.deleted_at is null and exists (
        select 1 from sales_channel_stock_location l
        where l.sales_channel_id = c.id and l.deleted_at is null))
    else c.id = any(:channels) and c.deleted_at is null end
  order by c.created_at, c.id`

/**
 * One row per period, channel, and in-store or not.
 *
 * Medusa keeps an order's current total up to date with changes, returns and
 * its own refunds. Refunds imported from Saleor are only payment records, so
 * they are taken off here, and so are the items of a Saleor return.
 */
const FIGURES = `
  with sale as (
    select o.id, o.version, o.status = 'canceled' as canceled,
      coalesce(o.sales_channel_id, '${NO_CHANNEL}') as channel_id,
      o.metadata->>'saleor_id' is not null as imported,
      o.created_at at time zone 'Asia/Kathmandu' as placed_at
    from "order" o
    where o.deleted_at is null and not o.is_draft_order and o.status <> 'draft'
      and o.created_at >= cast(:from as date)::timestamp at time zone 'Asia/Kathmandu'
      and o.created_at < (cast(:to as date) + 1)::timestamp at time zone 'Asia/Kathmandu'
      and (:everything or o.sales_channel_id = any(:channels))
  ),
  counted as (
    select sale.*,
      exists (
        select 1 from order_fulfillment x
        join fulfillment f on f.id = x.fulfillment_id and f.deleted_at is null
        where x.order_id = sale.id and x.deleted_at is null
          and jsonb_exists(f.metadata, '${SALE_KEY}')
      ) as in_store,
      coalesce((
        select sum(i.quantity - i.return_received_quantity)
        from order_item i join order_line_item l on l.id = i.item_id
        where i.order_id = sale.id and i.version = sale.version and i.deleted_at is null
          -- "Other charges" of an imported order is not a product.
          and not (sale.imported and l.product_id is null and l.metadata->>'saleor_id' is null)
      ), 0) - coalesce((
        select sum(fi.quantity) from order_fulfillment x
        join fulfillment f on f.id = x.fulfillment_id and f.deleted_at is null
        join fulfillment_item fi on fi.fulfillment_id = f.id and fi.deleted_at is null
        where x.order_id = sale.id and x.deleted_at is null
          and f.metadata->>'saleor_status' in ('returned', 'refunded_and_returned')
      ), 0) as products,
      coalesce((
        select (s.totals->>'current_order_total')::numeric
        from order_summary s
        where s.order_id = sale.id and s.version = sale.version and s.deleted_at is null
        limit 1
      ), 0) as total,
      coalesce((
        select (s.totals->>'pending_difference')::numeric
        from order_summary s
        where s.order_id = sale.id and s.version = sale.version and s.deleted_at is null
        limit 1
      ), 0) as pending,
      coalesce((
        select sum(r.amount) from order_payment_collection x
        join payment p on p.payment_collection_id = x.payment_collection_id and p.deleted_at is null
        join refund r on r.payment_id = p.id and r.deleted_at is null
        where x.order_id = sale.id and x.deleted_at is null
          and p.metadata->>'saleor_id' is not null and r.note = 'Refunded in Saleor'
      ), 0) as saleor_refunds,
      coalesce((
        select sum(m.amount - coalesce((
          select sum(a.amount) from order_shipping_method_adjustment a
          where a.shipping_method_id = m.id and a.deleted_at is null), 0))
        from order_shipping x
        join order_shipping_method m on m.id = x.shipping_method_id and m.deleted_at is null
        where x.order_id = sale.id and x.version = sale.version
          and x.return_id is null and x.deleted_at is null
      ), 0) as delivery
    from sale
  )
  select channel_id, in_store,
    to_char(case :period
      when 'day' then date_trunc('day', placed_at)
      when 'month' then date_trunc('month', placed_at)
      -- Postgres weeks start on Monday, Nepal's on Sunday.
      else date_trunc('week', placed_at + interval '1 day') - interval '1 day'
    end, 'YYYY-MM-DD') as start,
    count(*) filter (where canceled)::int as canceled,
    count(*) filter (where not canceled)::int as orders,
    coalesce(sum(greatest(products, 0)) filter (where not canceled), 0) as products,
    coalesce(sum(greatest(total - saleor_refunds, 0)) filter (where not canceled), 0) as amount,
    coalesce(sum(least(delivery, greatest(total - saleor_refunds, 0))) filter (where not canceled), 0) as delivery,
    coalesce(sum(least(greatest(pending - saleor_refunds, 0), greatest(total - saleor_refunds, 0))) filter (where not canceled), 0) as unpaid
  from counted
  group by 1, 2, 3`

const KEYS = ["orders", "products", "amount", "delivery", "unpaid"] as const

const zero = (): Figures => ({ orders: 0, products: 0, amount: 0, delivery: 0, unpaid: 0 })

function add(to: Figures, figures: Record<(typeof KEYS)[number], unknown>) {
  for (const key of KEYS) {
    // Postgres returns numeric columns as strings.
    to[key] = (toPaisa(to[key]) + toPaisa(Number(figures[key]))) / 100
  }
}

/** No scope means everything. */
export async function salesReport(
  container: MedusaContainer,
  { period, date }: { period: Period; date: string },
  scope?: StaffScope
): Promise<SalesReport> {
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const starts = Array.from({ length: PERIODS_SHOWN[period] }, (_, index) =>
    shiftPeriod(period, date, index + 1 - PERIODS_SHOWN[period])
  )
  const bindings = {
    everything: !scope || scope.full,
    channels: !scope || scope.full ? [] : scope.channelIds,
    period,
    from: starts[0],
    to: endOf(period, date),
  }
  const [{ rows: channels }, { rows }] = await Promise.all([
    pg.raw(CHANNELS, bindings),
    pg.raw(FIGURES, bindings),
  ])
  // An order whose channel is gone still belongs in the total.
  const known = new Set(channels.map((c: { id: string }) => c.id))
  if (rows.some((r: { channel_id: string }) => !known.has(r.channel_id))) {
    channels.push({ id: NO_CHANNEL, name: "No channel" })
  }

  const periods = starts.map((from) => ({
    from,
    to: endOf(period, from),
    total: zero(),
    channels: channels.map(
      (c: { id: string }): ChannelFigures => ({
        channel_id: c.id,
        ...zero(),
        in_store: zero(),
      })
    ),
    canceled: 0,
  }))
  const byStart = new Map(periods.map((p) => [p.from, p]))
  for (const row of rows) {
    const entry = byStart.get(row.start)!
    const id = known.has(row.channel_id) ? row.channel_id : NO_CHANNEL
    const channel = entry.channels.find((c: ChannelFigures) => c.channel_id === id)!
    entry.canceled += row.canceled
    add(entry.total, row)
    add(channel, row)
    if (row.in_store) {
      add(channel.in_store, row)
    }
  }
  return { period, channels, periods }
}
