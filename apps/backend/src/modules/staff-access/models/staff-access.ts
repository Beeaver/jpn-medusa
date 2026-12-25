import { model } from "@medusajs/framework/utils"

/**
 * Which orders a staff member may see and manage. Keyed by email, so access
 * can be set for somebody who is invited, or imported from Saleor, before
 * their Medusa user exists.
 */
const StaffAccess = model.define("staff_access", {
  id: model.id({ prefix: "stacc" }).primaryKey(),
  /** Always lowercase. */
  email: model.text().unique(),
  /** Owners: every channel, and every part of the admin. */
  full_access: model.boolean().default(false),
  /** Sales channel ids. Ignored when full_access is true. */
  sales_channel_ids: model.array(),
})

export default StaffAccess
