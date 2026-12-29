import { CustomerTeamOrder } from "@lib/util/team"
import { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import OrderDetail from "@modules/order/components/order-detail"
import TeamDetails from "@modules/order/components/team-details"
import { ChevronLeft } from "lucide-react"

/** One order in the customer's account. */
export default function OrderDetailsTemplate({
  order,
  channel,
  teams,
  openTeam,
}: {
  order: HttpTypes.StoreOrder
  channel: string
  /** Undefined when they couldn't be loaded. */
  teams?: CustomerTeamOrder[]
  /** The team whose details are open from the start. */
  openTeam?: string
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
      <div className="mt-4" data-testid="order-detail">
        <OrderDetail
          order={order}
          channel={channel}
          headingLevel={1}
          // They are in the team's pop-up.
          teamNote={teams?.length ? "" : undefined}
        >
          <TeamDetails order={order} teams={teams} openTeam={openTeam} />
        </OrderDetail>
      </div>
    </div>
  )
}
