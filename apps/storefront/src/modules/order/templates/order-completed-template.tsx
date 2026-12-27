import { HttpTypes } from "@medusajs/types"
import OrderDetail from "@modules/order/components/order-detail"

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
      className="mx-auto w-full max-w-3xl px-5 py-10 md:px-8"
      data-testid="order-complete-container"
    >
      <h1 className="text-2xl font-semibold sm:text-3xl">
        Thank you! Your order is placed.
      </h1>
      <p className="mb-8 mt-2 text-muted-foreground">
        We have it under{" "}
        <span className="break-words" data-testid="order-email">
          {order.email}
        </span>
        .
      </p>
      <OrderDetail order={order} channel={channel} />
    </div>
  )
}
