import { HttpTypes } from "@medusajs/types"
import type { StoreLine, StoreTotal } from "@xsite/ui-cart1"
import { getPrintText } from "./jersey-options"
import { getTeamName, getTeamOrderId } from "./team"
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
    .map((item) => {
      const teamOrderId = getTeamOrderId(item)
      const print = getPrintText(item)

      return {
        id: item.id,
        title: item.product_title ?? item.title,
        subtitle: item.variant_title || undefined,
        tag: print ? { text: print, note: "Printed" } : undefined,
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
        // A team order changes in its own form, together with its players.
        ...(teamOrderId && {
          group: {
            id: teamOrderId,
            label: `Team order: ${getTeamName(item)}`,
          },
          quantityLocked: true,
          editHref: item.product_handle
            ? toPath(
                `/products/${item.product_handle}/team?edit=${teamOrderId}`
              )
            : undefined,
          editLabel: "Edit team",
        }),
      }
    })
}

/** The checkout's summary has no groups, so each line names its team. */
export const toCheckoutLines = (
  cart: HttpTypes.StoreCart,
  toPath: (path: string) => string
): StoreLine[] =>
  toStoreLines(cart, toPath).map((line) => ({
    ...line,
    subtitle:
      [line.subtitle, line.group?.label].filter(Boolean).join(" · ") ||
      undefined,
  }))

/** Total rows as Medusa calculated them. Tax is part of the prices. */
export function toStoreTotals(
  cart: Pick<
    HttpTypes.StoreCart | HttpTypes.StoreOrder,
    | "original_item_total"
    | "discount_total"
    | "shipping_methods"
    | "original_shipping_total"
    | "total"
  >
): StoreTotal[] {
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
  const items = cart.items ?? []

  for (const item of items) {
    const limit = limits[item.variant_id ?? ""]
    // The same size can be in the bag more than once: printed, or for a team.
    const quantity = items.reduce(
      (sum, other) =>
        sum + (other.variant_id === item.variant_id ? other.quantity : 0),
      0
    )

    if (limit !== undefined && quantity > limit) {
      const name = [item.product_title ?? item.title, item.variant_title]
        .filter(Boolean)
        .join(", ")

      return limit > 0
        ? `Only ${limit} left of ${name}. Please lower the quantity.`
        : `${name} is sold out. Please remove it to check out.`
    }
  }
}
