import { formatOrderDate } from "@lib/util/order"
import { HttpTypes } from "@medusajs/types"
import OrderSections from "./order-sections"

/** Shown right after an order is placed. */
export default function OrderCompletedTemplate({
  order,
  channel,
}: {
  order: HttpTypes.StoreOrder
  channel: string
}) {
  return (
    <div
      className="mx-auto w-full max-w-5xl px-5 py-10 md:px-8"
      data-testid="order-complete-container"
    >
      <h1 className="text-2xl font-semibold sm:text-3xl">
        Thank you! Your order is placed.
      </h1>
      <p className="mb-8 mt-2 text-muted-foreground">
        Order #<span data-testid="order-id">{order.display_id}</span>,{" "}
        {formatOrderDate(order.created_at)},{" "}
        <span className="break-words" data-testid="order-email">
          {order.email}
        </span>
      </p>
      <OrderSections order={order} channel={channel} />
    </div>
  )
}
