import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  QueryContext,
} from "@medusajs/framework/utils"
import type { SaleProduct, Shop } from "./shared"

const PAGE = 24

/** Whole sets of a size the shop can hand over. Null when it isn't counted. */
const FREE = `
  left join lateral (
    select min(floor((coalesce(l.stocked_quantity, 0) - coalesce(l.reserved_quantity, 0)) / vi.required_quantity)) as free
    from product_variant_inventory_item vi
    left join inventory_level l on l.inventory_item_id = vi.inventory_item_id
      and l.location_id = :shop and l.deleted_at is null
    where vi.variant_id = v.id and vi.deleted_at is null
  ) stock on true`

/**
 * Drafts are left out unless the shop has them: whatever is on the shelf can
 * be sold, also when the website doesn't show it. What is in stock comes first.
 */
const PRODUCTS = `
  select p.id, p.title, p.thumbnail
  from product p
  join product_variant v on v.product_id = p.id and v.deleted_at is null
  ${FREE}
  where p.deleted_at is null
  group by p.id
  having (p.status = 'published' or bool_or(stock.free > 0))
    and concat_ws(' ', p.title,
      string_agg(concat_ws(' ', v.title, v.sku, v.barcode, v.ean, v.upc), ' ')) ilike all(:words)
  order by coalesce(bool_or(stock.free > 0), false) desc, lower(p.title), p.id
  limit ${PAGE}`

const VARIANTS = `
  select v.id, v.product_id, v.title, v.sku, v.barcode, v.ean, v.upc, v.manage_inventory, stock.free
  from product_variant v
  ${FREE}
  where v.deleted_at is null and v.product_id = any(:products)
  order by v.variant_rank nulls last, v.title, v.id`

export type VariantPrice = { price: number; original: number }

/** Today's prices, sales included, as the website charges them. */
export async function loadPrices(
  container: MedusaContainer,
  variantIds: string[]
): Promise<{ regionId: string; currency: string; prices: Map<string, VariantPrice> }> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  // Every channel sells in the one region, Nepal.
  const {
    data: [region],
  } = await query.graph({ entity: "region", fields: ["id", "currency_code"] })
  const { data } = await query.graph({
    entity: "product_variant",
    fields: ["id", "calculated_price.*"],
    filters: { id: variantIds },
    context: {
      calculated_price: QueryContext({
        region_id: region.id,
        currency_code: region.currency_code,
      }),
    },
  })
  return {
    regionId: region.id,
    currency: region.currency_code,
    prices: new Map(
      // The generated types leave out the calculated price.
      (data as any[]).flatMap((variant): [string, VariantPrice][] => {
        const calculated = variant.calculated_price
        const price = calculated?.calculated_amount
        return price === null || price === undefined
          ? []
          : [
              [
                variant.id,
                {
                  price: Number(price),
                  original: Number(calculated?.original_amount ?? price),
                },
              ],
            ]
      })
    ),
  }
}

export async function searchProducts(
  container: MedusaContainer,
  shop: Shop,
  q = ""
): Promise<SaleProduct[]> {
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const { rows: products } = await pg.raw(PRODUCTS, {
    shop: shop.id,
    words: q
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => `%${word.replace(/[\\%_]/g, "\\$&")}%`),
  })
  if (!products.length) {
    return []
  }
  const { rows: variants } = await pg.raw(VARIANTS, {
    shop: shop.id,
    products: products.map((p: { id: string }) => p.id),
  })
  const { prices } = await loadPrices(
    container,
    variants.map((v: { id: string }) => v.id)
  )

  return products.map((product: Omit<SaleProduct, "variants">) => ({
    ...product,
    variants: variants
      .filter((v: any) => v.product_id === product.id)
      .map((v: any) => ({
        id: v.id,
        title: v.title,
        codes: [v.sku, v.barcode, v.ean, v.upc].filter(Boolean),
        price: prices.get(v.id)?.price ?? null,
        available:
          v.manage_inventory && v.free !== null
            ? Math.max(0, Number(v.free))
            : null,
      })),
  }))
}
