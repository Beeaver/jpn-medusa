import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"

export type StockFilter = "all" | "in_stock" | "out_of_stock"

export type ChannelStockQuery = {
  sales_channel_id: string
  q?: string
  stock: StockFilter
  limit: number
  offset: number
}

export type ChannelStockItem = {
  /** Inventory item id. */
  id: string
  sku: string | null
  product: string
  variant: string
  /** Stocked quantity by stock location id. */
  by_location: Record<string, number>
  stocked: number
  reserved: number
  available: number
}

export type ChannelStock = {
  /** The stock locations the channel sells from. */
  locations: { id: string; name: string }[]
  items: ChannelStockItem[]
  count: number
  /** Units over all pages. */
  totals: { stocked: number; reserved: number; available: number }
  /** Sizes with stock at these locations whose product is not in the channel. */
  not_in_channel: number
  limit: number
  offset: number
}

/**
 * One row per inventory item whose product is in the channel, counting only
 * stock at the channel's locations. An item without a level there has 0.
 */
const ITEMS = `
  with item as (
    select i.id, i.sku,
      min(p.title) as product,
      min(v.title) as variant,
      min(v.variant_rank) as rank
    from inventory_item i
    join product_variant_inventory_item vi on vi.inventory_item_id = i.id and vi.deleted_at is null
    join product_variant v on v.id = vi.variant_id and v.deleted_at is null
    join product p on p.id = v.product_id and p.deleted_at is null
    join product_sales_channel pc on pc.product_id = p.id and pc.deleted_at is null
    where i.deleted_at is null and pc.sales_channel_id = :channel
    group by i.id, i.sku
  ),
  stock as (
    select l.inventory_item_id,
      sum(l.stocked_quantity) as stocked,
      sum(l.reserved_quantity) as reserved,
      jsonb_object_agg(l.location_id, l.stocked_quantity) as by_location
    from inventory_level l
    where l.deleted_at is null and l.location_id = any(:locations)
    group by l.inventory_item_id
  ),
  matching as (
    select item.*,
      coalesce(stock.stocked, 0) as stocked,
      coalesce(stock.reserved, 0) as reserved,
      coalesce(stock.by_location, '{}') as by_location
    from item left join stock on stock.inventory_item_id = item.id
    where concat_ws(' ', item.product, item.variant, item.sku) ilike all(:words)
      and (:stock = 'all' or (coalesce(stock.stocked, 0) > 0) = (:stock = 'in_stock'))
  )`

const NOT_IN_CHANNEL = `
  select count(distinct l.inventory_item_id)::int as count
  from inventory_level l
  join inventory_item i on i.id = l.inventory_item_id and i.deleted_at is null
  where l.deleted_at is null and l.stocked_quantity > 0 and l.location_id = any(:locations)
    and not exists (
      select 1 from product_variant_inventory_item vi
      join product_variant v on v.id = vi.variant_id and v.deleted_at is null
      join product p on p.id = v.product_id and p.deleted_at is null
      join product_sales_channel pc on pc.product_id = p.id and pc.deleted_at is null
      where vi.inventory_item_id = i.id and vi.deleted_at is null and pc.sales_channel_id = :channel
    )`

/** Every word has to appear, in any order. */
const toPatterns = (q = "") =>
  q
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => `%${word.replace(/[\\%_]/g, "\\$&")}%`)

export async function listChannelStock(
  container: MedusaContainer,
  { sales_channel_id, q, stock, limit, offset }: ChannelStockQuery
): Promise<ChannelStock> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)

  const {
    data: [channel],
  } = await query.graph({
    entity: "sales_channel",
    fields: ["id", "stock_locations.id", "stock_locations.name"],
    filters: { id: sales_channel_id },
  })
  if (!channel) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "This sales channel does not exist"
    )
  }
  const linked: ({ id: string; name: string } | null)[] =
    channel.stock_locations ?? []
  const locations = linked
    .flatMap((l) => (l ? [{ id: l.id, name: l.name }] : []))
    .sort((a, b) => a.name.localeCompare(b.name))

  const bindings = {
    channel: sales_channel_id,
    locations: locations.map((l) => l.id),
    words: toPatterns(q),
    stock,
    limit,
    offset,
  }
  const [page, totals, outside] = await Promise.all([
    pg.raw(
      `${ITEMS} select * from matching
       order by lower(product), product, rank nulls last, variant, id
       limit :limit offset :offset`,
      bindings
    ),
    pg.raw(
      `${ITEMS} select count(*)::int as count,
         coalesce(sum(stocked), 0) as stocked,
         coalesce(sum(reserved), 0) as reserved
       from matching`,
      bindings
    ),
    pg.raw(NOT_IN_CHANNEL, bindings),
  ])

  // Postgres returns numeric columns as strings.
  const quantities = (row: { stocked: string; reserved: string }) => ({
    stocked: Number(row.stocked),
    reserved: Number(row.reserved),
    available: Number(row.stocked) - Number(row.reserved),
  })
  const [total] = totals.rows
  return {
    locations,
    items: page.rows.map((row: any) => ({
      id: row.id,
      sku: row.sku,
      product: row.product,
      variant: row.variant,
      by_location: row.by_location,
      ...quantities(row),
    })),
    count: total.count,
    totals: quantities(total),
    not_in_channel: outside.rows[0].count,
    limit,
    offset,
  }
}
