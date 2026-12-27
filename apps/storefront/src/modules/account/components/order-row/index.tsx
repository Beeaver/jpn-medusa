import { convertToLocale } from "@lib/util/money"
import { countItems, formatOrderDate, getOrderStatus } from "@lib/util/order"
import { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import ItemImage from "@modules/order/components/item-image"
import OrderStatus from "@modules/order/components/order-status"
import { ChevronRight } from "lucide-react"

const MAX_IMAGES = 3

/** An order in a list. All of it opens the order. */
export default function OrderRow({ order }: { order: HttpTypes.StoreOrder }) {
  const items = order.items ?? []
  const more = items.length - MAX_IMAGES

  return (
    <li>
      <LocalizedClientLink
        href={`/account/orders/details/${order.id}`}
        className="flex items-center gap-4 py-4 hover:bg-muted sm:px-3"
        data-testid="order-card"
      >
        <span className="flex gap-1">
          {items.slice(0, MAX_IMAGES).map((item, index) => (
            <ItemImage
              key={item.id}
              src={item.thumbnail}
              className={`size-16 ${index ? "hidden sm:flex" : ""}`}
            />
          ))}
          {more > 0 && (
            <span className="hidden size-16 items-center justify-center bg-muted text-sm sm:flex">
              +{more}
            </span>
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col items-start gap-x-4 gap-y-2 sm:flex-row sm:items-center sm:justify-between">
          <span>
            <span className="block font-semibold">
              Order #
              <span data-testid="order-display-id">{order.display_id}</span>
            </span>
            <span className="block text-sm text-muted-foreground">
              {formatOrderDate(order.created_at)}
            </span>
            <span className="block text-sm text-muted-foreground">
              {countItems(order)},{" "}
              {convertToLocale({
                amount: order.total,
                currency_code: order.currency_code,
              })}
            </span>
          </span>
          <OrderStatus {...getOrderStatus(order)} />
        </span>
        <ChevronRight
          className="size-5 shrink-0 text-muted-foreground"
          aria-hidden
        />
      </LocalizedClientLink>
    </li>
  )
}
