import { model } from "@medusajs/framework/utils"
import { TEAM_STATUSES } from "../../../lib/team-orders/rules"

/**
 * One team's jerseys, inside a cart and later the order made from that cart.
 * The order is found through `cart_id` (Medusa links the two itself), so a team
 * order without an order is one still in somebody's bag.
 */
const TeamOrder = model
  .define("team_order", {
    id: model.id({ prefix: "team" }).primaryKey(),
    cart_id: model.text(),
    team_name: model.text().searchable(),
    status: model.enum([...TEAM_STATUSES]),
    /** False while the order holds jerseys by quantity, without sizes. */
    sizes_on_order: model.boolean(),
    /** TeamJersey[], as ordered. */
    jerseys: model.json(),
    /** TeamPlayer[]. Always read and saved as a whole. */
    players: model.json(),
    /** Goes up with every save, so nobody overwrites changes they haven't seen. */
    revision: model.number().default(1),
    /** The design the customer approved. Nothing changes after that. */
    approved_version: model.number().nullable(),
    link_token: model.text().unique().nullable(),
    link_expires_at: model.dateTime().nullable(),
  })
  .indexes([{ on: ["cart_id"] }])

export default TeamOrder
