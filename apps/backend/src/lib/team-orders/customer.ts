import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getConversation, TeamConversation } from "./designs"
import {
  getPlaced,
  gone,
  loadSizes,
  PLACED,
  TeamLinkData,
  withSizes,
} from "./orders"
import { countFilled } from "./rules"
import { TeamOrderRecord } from "./store"

/** Team orders as the customer who placed the order sees them. */
export type CustomerTeamOrder = Pick<
  TeamOrderRecord,
  "id" | "team_name" | "status" | "players"
> & {
  /** Jerseys that have all their details. */
  filled: number
  jerseys: TeamLinkData["jerseys"]
  conversation: TeamConversation
}

/** The team orders in one of the customer's own orders. */
export async function listCustomerTeamOrders(
  container: MedusaContainer,
  customerId: string,
  orderId: string
): Promise<CustomerTeamOrder[]> {
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const { rows } = await pg.raw(
    `select t.id, t.team_name, t.status, t.jerseys, t.players
     ${PLACED} and o.id = ? and o.customer_id = ? order by t.created_at, t.id`,
    [orderId, customerId]
  )
  return Promise.all(
    rows.map(async ({ id, team_name, status, jerseys, players }: TeamOrderRecord) => {
      const [sizes, conversation] = await Promise.all([
        loadSizes(container, jerseys),
        getConversation(container, id),
      ])
      return {
        id,
        team_name,
        status,
        players,
        filled: countFilled(players),
        jerseys: withSizes(jerseys, sizes),
        conversation,
      }
    })
  )
}

/** Refuses a team order that isn't in one of the customer's own orders. */
export async function assertOwnTeamOrder(
  container: MedusaContainer,
  customerId: string,
  id: string
) {
  const { order } = await getPlaced(container, { id })
  if (order.customer_id !== customerId) {
    throw gone()
  }
}
