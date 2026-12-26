import {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"

const refuse = (message: string) =>
  new MedusaError(MedusaError.Types.NOT_ALLOWED, message)

const isTeamLine = (item?: { metadata?: unknown } | null) =>
  (item?.metadata as { team_order_id?: unknown } | null | undefined)
    ?.team_order_id !== undefined

/**
 * Keeps the lines of a team order in step with its list of players. They can
 * only change as a whole, through /store/team-orders, so Medusa's own cart
 * routes may not add, change or remove one.
 */
export async function teamLineGuard(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  if (req.method === "GET") {
    return next()
  }
  const body = (req.body ?? {}) as {
    metadata?: unknown
    items?: { metadata?: unknown }[]
  }
  if (
    isTeamLine(body) ||
    (Array.isArray(body.items) && body.items.some(isTeamLine))
  ) {
    throw refuse("Team jerseys are added through a team order")
  }

  const lineId = /\/line-items\/([^/?]+)/.exec(req.originalUrl)?.[1]
  if (lineId) {
    const [line] = await req.scope
      .resolve(Modules.CART)
      .listLineItems(
        { id: decodeURIComponent(lineId) },
        { select: ["id", "metadata"], take: 1 }
      )
    if (isTeamLine(line)) {
      throw refuse(
        "This jersey is part of a team order. Change or remove the team order instead."
      )
    }
  }
  next()
}
