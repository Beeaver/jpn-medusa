import { toStoreTotals } from "@lib/util/bag"
import {
  formatOrderDate,
  getOrderEvents,
  getOrderPayment,
  getOrderStatus,
  isPickupOrder,
  toOrderLines,
} from "@lib/util/order"
import { getPrint } from "@lib/util/jersey-options"
import { getChannelLocale } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import Help from "@modules/order/components/help"
import OrderDelivery from "@modules/order/components/order-delivery"
import OrderPayment from "@modules/order/components/order-payment"
import PrintDetails from "@modules/order/components/print-details"
import { AccountOrderDetail } from "@xsite/ui-account1"
import Link from "next/link"
import { ReactNode } from "react"

/** An order with its progress, items, totals, payment and delivery. */
export default function OrderDetail({
  order,
  channel,
  headingLevel,
  teamNote,
  itemActions,
  children,
}: {
  order: HttpTypes.StoreOrder
  channel: string
  /** 1 where the order number is the page's title. */
  headingLevel?: 1 | 2
  /** Shown on a team's jerseys that have no sizes yet. */
  teamNote?: string
  /** A button on an item, by the item's id. */
  itemActions?: Record<string, ReactNode>
  /** More about the order, below its items. */
  children?: ReactNode
}) {
  const payment = getOrderPayment(order)
  const hasDelivery =
    !!order.shipping_methods?.length || !!order.shipping_address

  const actions: Record<string, ReactNode> = {
    ...Object.fromEntries(
      (order.items ?? [])
        .filter(getPrint)
        .map((item) => [item.id, <PrintDetails key={item.id} item={item} />])
    ),
    ...itemActions,
  }

  return (
    <>
      <AccountOrderDetail
        number={`#${order.display_id}`}
        headingLevel={headingLevel}
        status={getOrderStatus(order)}
        events={getOrderEvents(order).map(({ label, at }) => ({
          label,
          date: at ? formatOrderDate(at) : "",
        }))}
        lines={toOrderLines(order, channel, teamNote).map((line) => ({
          ...line,
          action: actions[line.id],
        }))}
        totals={toStoreTotals(order).map((row) => ({
          ...row,
          display:
            row.label === "Delivery" && row.amount === 0 ? "Free" : undefined,
        }))}
        payment={
          payment.method || payment.status ? (
            <OrderPayment {...payment} />
          ) : undefined
        }
        delivery={hasDelivery ? <OrderDelivery order={order} /> : undefined}
        currency="NPR"
        locale={getChannelLocale(channel)}
        linkComponent={Link}
        labels={{
          delivery: isPickupOrder(order) ? "Pickup" : "Delivery",
        }}
      >
        {children}
      </AccountOrderDetail>
      <div className="mt-8 border-t border-border pt-6">
        <Help channel={channel} orderNumber={order.display_id!} />
      </div>
    </>
  )
}
