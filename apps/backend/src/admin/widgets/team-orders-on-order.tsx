import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { Container, Heading, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router-dom"
import type { TeamOrderList } from "../../lib/team-orders/orders"
import { adminFetch } from "../lib/staff-access"
import { TeamStatusBadge } from "../lib/team-orders"

/** Points from a normal order to the team orders in it. */
const TeamOrdersOnOrder = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const { data } = useQuery({
    queryKey: ["team-orders", "list", "order", order.id],
    queryFn: () => adminFetch<TeamOrderList>(`team-orders?order_id=${order.id}`),
  })
  if (!data?.team_orders.length) {
    return null
  }
  return (
    <Container className="divide-y p-0">
      <Heading level="h2" className="px-6 py-4">
        Team orders
      </Heading>
      {data.team_orders.map((team) => (
        <Link
          key={team.id}
          to={`/team-orders/${team.id}`}
          className="hover:bg-ui-bg-base-hover flex items-center justify-between gap-3 px-6 py-3"
        >
          <span>
            <Text size="small" weight="plus">
              {team.team_name}
            </Text>
            <Text size="small" className="text-ui-fg-subtle">
              {`${team.filled} of ${team.quantity} with details`}
            </Text>
          </span>
          <TeamStatusBadge {...team} />
        </Link>
      ))}
    </Container>
  )
}

export const config = defineWidgetConfig({ zone: "order.details.side.before" })

export default TeamOrdersOnOrder
