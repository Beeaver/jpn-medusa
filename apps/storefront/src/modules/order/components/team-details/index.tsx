import { CustomerTeamOrder, getTeamOrderId } from "@lib/util/team"
import { HttpTypes } from "@medusajs/types"
import { Text } from "@modules/common/components/ui"
import TeamDialog from "@modules/order/components/team-dialog"

/** A button for each team in the customer's order, which opens its details. */
export default function TeamDetails({
  order,
  teams,
  openTeam,
}: {
  order: HttpTypes.StoreOrder
  /** Undefined when they couldn't be loaded. */
  teams?: CustomerTeamOrder[]
  openTeam?: string
}) {
  if (!teams) {
    return order.items?.some(getTeamOrderId) ? (
      <Text role="alert">
        We couldn&apos;t load the team&apos;s names and numbers. Please reload
        the page.
      </Text>
    ) : null
  }

  return teams.map((team) => (
    <TeamDialog
      key={team.id}
      team={team}
      orderId={order.id}
      isCanceled={order.status === "canceled"}
      defaultOpen={team.id === openTeam}
    />
  ))
}
