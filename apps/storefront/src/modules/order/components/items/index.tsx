import { convertToLocale } from "@lib/util/money"
import { getTeamName, getTeamOrderId } from "@lib/util/team"
import { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import ItemImage from "@modules/order/components/item-image"

export default function Items({
  order,
  teamNote = "We'll send you a link to fill in names, numbers and sizes.",
}: {
  order: HttpTypes.StoreOrder
  /** Shown on a team's jerseys that have no sizes yet. */
  teamNote?: string
}) {
  const format = (amount: number) =>
    convertToLocale({ amount, currency_code: order.currency_code })

  return (
    <ul
      className="divide-y divide-border border-y border-border"
      data-testid="products-table"
    >
      {order.items?.map((item) => {
        const title = item.product_title ?? item.title
        // Imported lines know their product, but not its address.
        const handle = item.product_handle ?? item.product?.handle
        const teamName = getTeamName(item)
        // Before discounts, which have their own row in the totals.
        const total = item.original_total ?? item.unit_price * item.quantity

        return (
          <li
            key={item.id}
            className="flex gap-4 py-4"
            data-testid="product-row"
          >
            <ItemImage src={item.thumbnail} className="size-20" />
            <div className="min-w-0 flex-1">
              <p className="break-words font-medium" data-testid="product-name">
                {handle ? (
                  <LocalizedClientLink
                    href={`/products/${handle}`}
                    className="hover:underline"
                  >
                    {title}
                  </LocalizedClientLink>
                ) : (
                  title
                )}
              </p>
              <div className="mt-1 text-sm text-muted-foreground">
                {item.variant_title && (
                  <p data-testid="product-variant">{item.variant_title}</p>
                )}
                {teamName && <p>Team order: {teamName}</p>}
                {getTeamOrderId(item) && !item.variant_title && (
                  <p>{teamNote}</p>
                )}
                <p>
                  Quantity{" "}
                  <span data-testid="product-quantity">{item.quantity}</span>
                  {item.quantity > 1 && ` × ${format(total / item.quantity)}`}
                </p>
              </div>
            </div>
            <p className="whitespace-nowrap font-medium tabular-nums">
              {format(total)}
            </p>
          </li>
        )
      })}
    </ul>
  )
}
