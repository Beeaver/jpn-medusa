import {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { PRINT_KEY } from "../jersey-options/print"

const refuse = (message: string) =>
  new MedusaError(MedusaError.Types.NOT_ALLOWED, message)

const isTeamLine = (item?: { metadata?: unknown } | null) =>
  (item?.metadata as { team_order_id?: unknown } | null | undefined)
    ?.team_order_id !== undefined

const isPrintedLine = (item?: { metadata?: unknown } | null) =>
  (item?.metadata as Record<string, unknown> | null | undefined)?.[
    PRINT_KEY
  ] !== undefined

/**
 * Keeps the lines of a team order in step with its list of players. They can
 * only change as a whole, through /store/team-orders, so Medusa's own cart
 * routes may not add, change or remove one.
 *
 * A jersey with a customer's name is added through /store/personalised-items,
 * which charges for the print. Its quantity can change here, its print can't.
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
  const added = [body, ...(Array.isArray(body.items) ? body.items : [])]
  if (added.some(isTeamLine)) {
    throw refuse("Team jerseys are added through a team order")
  }
  if (added.some(isPrintedLine)) {
    throw refuse("A name and number can't be added this way")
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
    if (isPrintedLine(line) && body.metadata !== undefined) {
      throw refuse("The name and number of this jersey can't be changed")
    }
  }
  next()
}
