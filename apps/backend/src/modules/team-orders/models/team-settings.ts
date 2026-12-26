import { model } from "@medusajs/framework/utils"

/** A single row. Everything is off until the shop sets it. */
const TeamSettings = model.define("team_settings", {
  id: model.id({ prefix: "teamset" }).primaryKey(),
  min_quantity: model.number().nullable(),
  /** Added to the price of every team jersey, in the store's currency. */
  printing_charge: model.number().nullable(),
  /** Off the jersey's price, before the printing charge. */
  discount_percent: model.number().nullable(),
  /** Jerseys in the team order from which the discount applies. */
  discount_from: model.number().nullable(),
})

export default TeamSettings
