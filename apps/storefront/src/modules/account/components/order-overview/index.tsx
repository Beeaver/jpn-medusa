import { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import OrderRow from "../order-row"

export default function OrderOverview({
  orders,
}: {
  orders: HttpTypes.StoreOrder[]
}) {
  if (!orders.length) {
    return (
      <div className="bg-muted p-6" data-testid="no-orders-container">
        <p className="font-medium">You have no orders yet.</p>
        <p className="mt-1 text-sm text-muted-foreground">
          When you order, you can follow it here.
        </p>
        <LocalizedClientLink
          href="/products"
          className="mt-4 inline-flex min-h-12 items-center bg-primary px-6 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          Browse jerseys
        </LocalizedClientLink>
      </div>
    )
  }

  return (
    <ul className="divide-y divide-border border-y border-border">
      {orders.map((order) => (
        <OrderRow key={order.id} order={order} />
      ))}
    </ul>
  )
}
