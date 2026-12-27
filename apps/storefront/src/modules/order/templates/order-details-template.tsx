import {
  formatOrderDate,
  getOrderEvents,
  getOrderStatus,
} from "@lib/util/order"
import { CustomerTeamOrder } from "@lib/util/team"
import { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import OrderStatus from "@modules/order/components/order-status"
import TeamDetails from "@modules/order/components/team-details"
import { ChevronLeft } from "lucide-react"
import OrderSections from "./order-sections"

/** One order in the customer's account. */
export default function OrderDetailsTemplate({
  order,
  channel,
  teams,
}: {
  order: HttpTypes.StoreOrder
  channel: string
  /** Undefined when they couldn't be loaded. */
  teams?: CustomerTeamOrder[]
}) {
  return (
    <div data-testid="order-details-container">
      <LocalizedClientLink
        href="/account/orders"
        className="-ml-1 inline-flex items-center gap-1 py-2 text-sm hover:underline"
        data-testid="back-to-overview-button"
      >
        <ChevronLeft className="size-4" aria-hidden />
        All orders
      </LocalizedClientLink>
      <div className="mb-8 mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold sm:text-3xl">
          Order #<span data-testid="order-id">{order.display_id}</span>
        </h1>
        <OrderStatus {...getOrderStatus(order)} />
      </div>
      <OrderSections
        order={order}
        channel={channel}
        teamNote={
          teams?.length ? "The team's details are listed below." : undefined
        }
      >
        <TeamDetails order={order} teams={teams} />
        <section>
          <h2 className="mb-3 font-semibold">Progress</h2>
          <ol className="text-sm" data-testid="order-events">
            {getOrderEvents(order).map(({ label, at }, index) => (
              <li
                key={index}
                className="relative flex gap-3 pb-4 before:absolute before:bottom-0 before:left-[0.3125rem] before:top-3 before:w-px before:bg-border last:pb-0 last:before:hidden"
              >
                <span
                  aria-hidden
                  className="relative mt-1.5 size-[0.6875rem] shrink-0 rounded-full bg-foreground"
                />
                <span className="font-medium">{label}</span>
                {at && (
                  <time dateTime={at} className="text-muted-foreground">
                    {formatOrderDate(at)}
                  </time>
                )}
              </li>
            ))}
          </ol>
        </section>
      </OrderSections>
    </div>
  )
}
