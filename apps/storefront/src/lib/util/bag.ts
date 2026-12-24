import { HttpTypes } from "@medusajs/types"
import type { StoreLine, StoreTotal } from "@xsite/ui-cart1"
import { MAX_QUANTITY } from "./xsite"

/** Adapters from a Medusa cart to the xsite cart and checkout. */

/** Newest line first, as in the rest of the store. */
export function toStoreLines(
  cart: HttpTypes.StoreCart | null | undefined,
  toPath: (path: string) => string,
  limits: Record<string, number> = {}
): StoreLine[] {
  return [...(cart?.items ?? [])]
    .sort((a, b) =>
      String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""))
    )
    .map((item) => ({
      id: item.id,
      title: item.product_title ?? item.title,
      subtitle: item.variant_title ?? undefined,
      thumbnail: item.thumbnail,
      href: item.product_handle
        ? toPath(`/products/${item.product_handle}`)
        : undefined,
      quantity: item.quantity,
      // Only useful next to a line total that covers more than one.
      unitPrice:
        item.quantity > 1
          ? (item.original_total ?? item.unit_price * item.quantity) /
            item.quantity
          : undefined,
      // Before promotions, which have their own row in the totals.
      total:
        item.original_total ?? item.total ?? item.unit_price * item.quantity,
      maxQuantity: Math.min(
        limits[item.variant_id ?? ""] ?? MAX_QUANTITY,
        MAX_QUANTITY
      ),
    }))
}

/** Total rows as Medusa calculated them. Tax is part of the prices. */
export function toStoreTotals(cart: HttpTypes.StoreCart): StoreTotal[] {
  return [
    { label: "Subtotal", amount: cart.original_item_total },
    ...(cart.discount_total
      ? [{ label: "Discount", amount: -cart.discount_total }]
      : []),
    ...(cart.shipping_methods?.length
      ? [{ label: "Delivery", amount: cart.original_shipping_total }]
      : []),
    { label: "Total", amount: cart.total },
  ]
}

/** Why the bag can't be ordered as it is, or undefined when it can. */
export function findBagProblem(
  cart: HttpTypes.StoreCart,
  limits: Record<string, number>
): string | undefined {
  for (const item of cart.items ?? []) {
    const limit = limits[item.variant_id ?? ""]

    if (limit !== undefined && item.quantity > limit) {
      const name = [item.product_title ?? item.title, item.variant_title]
        .filter(Boolean)
        .join(", ")

      return limit > 0
        ? `Only ${limit} left of ${name}. Please lower the quantity.`
        : `${name} is sold out. Please remove it to check out.`
    }
  }
}
