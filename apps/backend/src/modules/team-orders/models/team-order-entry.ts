import { model } from "@medusajs/framework/utils"
import { ENTRY_KINDS } from "../../../lib/team-orders/rules"

/**
 * One entry in the conversation between the shop and the customer about a team
 * order's design. Entries are only added, never changed.
 */
const TeamOrderEntry = model
  .define("team_order_entry", {
    id: model.id({ prefix: "teament" }).primaryKey(),
    team_order_id: model.text(),
    author: model.enum(["shop", "customer"]),
    /** Which member of staff, for the admin only. */
    staff_name: model.text().nullable(),
    kind: model.enum([...ENTRY_KINDS]),
    text: model.text().nullable(),
    /** string[], the addresses of a design's pictures. */
    images: model.json().nullable(),
    /** Set on a design, and on the answer to one. */
    version: model.number().nullable(),
  })
  .indexes([{ on: ["team_order_id", "created_at"] }])

export default TeamOrderEntry
