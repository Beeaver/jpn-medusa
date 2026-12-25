import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import {
  listOwnerEmails,
  normalizeEmail,
  setStaffAccess,
} from "../../../lib/staff-access/access"
import { STAFF_ACCESS_MODULE } from "../../../modules/staff-access"
import type StaffAccessModuleService from "../../../modules/staff-access/service"

// The guard in api/middlewares.ts only lets staff with full access in here.

const Body = z
  .object({
    email: z.string().trim().email(),
    full_access: z.boolean(),
    sales_channel_ids: z.array(z.string()).default([]),
  })
  .strict()

/** Users, open invites and anyone set up in advance, with their access. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const service =
    req.scope.resolve<StaffAccessModuleService>(STAFF_ACCESS_MODULE)

  const [{ data: users }, { data: invites }, rows] = await Promise.all([
    query.graph({
      entity: "user",
      fields: ["email", "first_name", "last_name"],
    }),
    query.graph({ entity: "invite", fields: ["email", "accepted"] }),
    service.listStaffAccesses({}, { take: null }),
  ])

  type Entry = {
    email: string
    name: string
    status: "active" | "invited" | "not_invited"
    full_access: boolean
    sales_channel_ids: string[]
  }
  const staff = new Map<string, Entry>()
  const entry = (email: string, status: Entry["status"], name = "") => {
    const key = normalizeEmail(email)
    if (!staff.has(key)) {
      staff.set(key, {
        email: key,
        name,
        status,
        full_access: false,
        sales_channel_ids: [],
      })
    }
    return staff.get(key)!
  }
  users.forEach((u) =>
    entry(
      u.email,
      "active",
      [u.first_name, u.last_name].filter(Boolean).join(" ")
    )
  )
  invites.filter((i) => !i.accepted).forEach((i) => entry(i.email, "invited"))
  rows.forEach((row) =>
    Object.assign(entry(row.email, "not_invited"), {
      full_access: row.full_access,
      sales_channel_ids: row.sales_channel_ids,
    })
  )

  res.json({
    staff: [...staff.values()].sort((a, b) => a.email.localeCompare(b.email)),
  })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = Body.safeParse(req.body)
  if (!parsed.success) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Send an email, full_access and sales_channel_ids"
    )
  }
  const input = { ...parsed.data, email: normalizeEmail(parsed.data.email) }

  if (!input.full_access) {
    const owners = await listOwnerEmails(req.scope)
    if (owners.length === 1 && owners[0] === input.email) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "This is the only person with full access. Give someone else full access first."
      )
    }
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const { data: channels } = await query.graph({
      entity: "sales_channel",
      fields: ["id"],
    })
    const known = new Set(channels.map((c) => c.id))
    if (input.sales_channel_ids.some((id) => !known.has(id))) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "One of the channels does not exist"
      )
    }
  }

  await setStaffAccess(req.scope, [input])
  res.json({ staff: input })
}
