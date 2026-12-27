import { HttpTypes } from "@medusajs/types"
import Help from "@modules/order/components/help"
import Items from "@modules/order/components/items"
import OrderDelivery from "@modules/order/components/order-delivery"
import OrderSummary from "@modules/order/components/order-summary"
import { ReactNode } from "react"

/** An order's items next to its totals, delivery and help. */
export default function OrderSections({
  order,
  channel,
  teamNote,
  children,
}: {
  order: HttpTypes.StoreOrder
  channel: string
  teamNote?: string
  /** More about the order, below its items. */
  children?: ReactNode
}) {
  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_18rem] md:items-start">
      <div className="flex min-w-0 flex-col gap-8">
        <section>
          <h2 className="mb-3 font-semibold">Items</h2>
          <Items order={order} teamNote={teamNote} />
        </section>
        {children}
      </div>
      <div className="flex flex-col gap-6">
        <OrderSummary order={order} />
        <OrderDelivery order={order} />
        <Help channel={channel} orderNumber={order.display_id!} />
      </div>
    </div>
  )
}
