import { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { setStaffAccess } from "../lib/staff-access/access"

/**
 * Runs once, on the deploy that introduces staff access: everybody who could
 * already sign in keeps full access.
 */
export default async function grantExistingStaffFullAccess({
  container,
}: ExecArgs) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: users } = await query.graph({
    entity: "user",
    fields: ["email"],
  })
  await setStaffAccess(
    container,
    users.map((user) => ({
      email: user.email,
      full_access: true,
      sales_channel_ids: [],
    }))
  )
}
