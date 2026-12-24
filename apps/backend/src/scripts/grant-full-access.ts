import { ExecArgs } from "@medusajs/framework/types"
import { setStaffAccess } from "../lib/staff-access/access"

/**
 * Way back in when nobody with full access can sign in any more:
 *
 *   npx medusa exec ./src/scripts/grant-full-access.js <email>
 */
export default async function grantFullAccess({ container, args }: ExecArgs) {
  const [email] = args
  if (!email) {
    throw new Error("Give the email of the staff member")
  }
  await setStaffAccess(container, [
    { email, full_access: true, sales_channel_ids: [] },
  ])
  console.log(`${email} now has full access`)
}
