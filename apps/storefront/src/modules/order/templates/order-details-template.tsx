import { CustomerTeamOrder, getTeamOrderId } from "@lib/util/team"
import { HttpTypes } from "@medusajs/types"
import { Text } from "@modules/common/components/ui"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import OrderDetail from "@modules/order/components/order-detail"
import TeamDialog from "@modules/order/components/team-dialog"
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
  // A team can have several items: one for each jersey and size. They share one
  // button, on the first.
  const teamActions = Object.fromEntries(
    (teams ?? []).flatMap((team) => {
      const item = order.items?.find((i) => getTeamOrderId(i) === team.id)
      return item
        ? [
            [
              item.id,
              <TeamDialog
                key={team.id}
                team={team}
                orderId={order.id}
                isCanceled={order.status === "canceled"}
                defaultOpen={team.id === openTeam}
              />,
            ],
          ]
        : []
    })
  )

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
          itemActions={teamActions}
        >
          {!teams && order.items?.some(getTeamOrderId) && (
            <Text role="alert">
              We couldn&apos;t load the team&apos;s names and numbers. Please
              reload the page.
            </Text>
          )}
        </OrderDetail>
      </div>
    </div>
  )
}
