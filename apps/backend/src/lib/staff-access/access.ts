import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { STAFF_ACCESS_MODULE } from "../../modules/staff-access"
import type StaffAccessModuleService from "../../modules/staff-access/service"

export type StaffScope =
  | { full: true }
  /** An empty list means the person sees no orders at all. */
  | { full: false; channelIds: string[] }

export type StaffAccessInput = {
  email: string
  full_access: boolean
  sales_channel_ids: string[]
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase()

const service = (container: MedusaContainer) =>
  container.resolve<StaffAccessModuleService>(STAFF_ACCESS_MODULE)

/**
 * What a signed-in staff member may see. Somebody nobody has set up yet gets
 * no orders, so a new invite is never wider than intended.
 *
 * The exception is a store without any owner: the first person to sign in who
 * has not been limited becomes its owner. Without that, a fresh install would
 * lock everybody out.
 */
export async function resolveStaffScope(
  container: MedusaContainer,
  userId: string
): Promise<StaffScope> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: users } = await query.graph({
    entity: "user",
    fields: ["id", "email"],
    filters: { id: userId },
  })
  if (!users.length) {
    return { full: false, channelIds: [] }
  }

  const email = normalizeEmail(users[0].email)
  const staffAccess = service(container)
  const [access] = await staffAccess.listStaffAccesses({ email }, { take: 1 })
  if (access) {
    return access.full_access
      ? { full: true }
      : { full: false, channelIds: access.sales_channel_ids }
  }

  if ((await listOwnerEmails(container)).length) {
    return { full: false, channelIds: [] }
  }
  await setStaffAccess(container, [
    { email, full_access: true, sales_channel_ids: [] },
  ])
  return { full: true }
}

/** Creates or replaces access by email. Safe to repeat. */
export async function setStaffAccess(
  container: MedusaContainer,
  entries: StaffAccessInput[]
): Promise<void> {
  // The last entry wins when an email is listed twice.
  const byEmail = new Map(
    entries.map((entry) => {
      const email = normalizeEmail(entry.email)
      return [
        email,
        {
          email,
          full_access: entry.full_access,
          sales_channel_ids: entry.full_access
            ? []
            : [...new Set(entry.sales_channel_ids)],
        },
      ]
    })
  )
  if (!byEmail.size) {
    return
  }

  const staffAccess = service(container)
  const existing = await staffAccess.listStaffAccesses(
    { email: [...byEmail.keys()] },
    { take: byEmail.size }
  )
  const ids = new Map(existing.map((row) => [row.email, row.id]))
  const rows = [...byEmail.values()]

  await staffAccess.createStaffAccesses(rows.filter((r) => !ids.has(r.email)))
  await staffAccess.updateStaffAccesses(
    rows
      .filter((r) => ids.has(r.email))
      .map((r) => ({ id: ids.get(r.email)!, ...r }))
  )
}

/** Emails with full access that belong to a user who can sign in. */
export async function listOwnerEmails(
  container: MedusaContainer
): Promise<string[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const [owners, { data: users }] = await Promise.all([
    service(container).listStaffAccesses({ full_access: true }, { take: null }),
    query.graph({ entity: "user", fields: ["email"] }),
  ])
  const userEmails = new Set(users.map((u) => normalizeEmail(u.email)))
  return owners.map((o) => o.email).filter((email) => userEmails.has(email))
}
