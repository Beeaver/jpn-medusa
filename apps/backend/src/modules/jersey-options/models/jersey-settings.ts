import { model } from "@medusajs/framework/utils"

/** A single row. */
const JerseySettings = model.define("jersey_settings", {
  id: model.id({ prefix: "jerseyset" }).primaryKey(),
  /** For a name and number on one jersey. Not offered until it is set. */
  print_charge: model.number().nullable(),
  /** Shown to the customer, such as a rule about returns. */
  print_note: model.text().nullable(),
})

export default JerseySettings
