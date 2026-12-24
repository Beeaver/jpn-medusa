import { z } from "@medusajs/framework/zod"
import { connect, disconnect } from "../../../../lib/saleor-migration/connection"
import { handle, pageState, parse, requireIdle } from "../helpers"

const Connection = z.object({
  host: z.string().trim().min(1).max(255),
  port: z.coerce.number().int().min(1).max(65535),
  database: z.string().trim().min(1).max(128),
  user: z.string().trim().min(1).max(128),
  password: z.string().max(1024),
  ssl: z.enum(["off", "verify", "no-verify"]),
})

/** Tests the details and, when they work, keeps them in memory only. */
export const POST = handle(async (req) => {
  requireIdle()
  await connect(parse(Connection, req.body))
  return await pageState(req.scope)
})

export const DELETE = handle(async (req) => {
  requireIdle()
  await disconnect()
  return await pageState(req.scope)
})
