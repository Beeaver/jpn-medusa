import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getLedger, settleCart } from "../lib/esewa/settle"
import { esewaOptions } from "../modules/esewa/lib"

/** eSewa is probably down, so the rest can wait for the next run. */
const MAX_FAILURES = 3

/**
 * eSewa has no webhook: an order is normally placed when the customer's
 * browser comes back to the storefront. This job asks eSewa about every payment
 * that can still change. It places the orders of customers who paid and never
 * came back, and reports money that belongs to no order.
 */
export default async function reconcileEsewaPayments(container: MedusaContainer) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const { environment, productCode } = esewaOptions()

  const due = await getLedger(container).listEsewaTransactions(
    {
      environment,
      product_code: productCode,
      cart_id: { $ne: null },
      next_check_at: { $lte: new Date() },
    },
    { select: ["id", "cart_id"], order: { next_check_at: "ASC" }, take: 500 }
  )
  const cartIds = new Set(due.flatMap(({ cart_id }) => cart_id ?? []))

  let failures = 0
  for (const cartId of cartIds) {
    try {
      failures =
        (await settleCart(container, cartId)) === "unknown" ? failures + 1 : 0
    } catch (error) {
      logger.error(`eSewa: cart ${cartId}: ${(error as Error).message}`)
    }
    if (failures >= MAX_FAILURES) {
      logger.warn("eSewa does not answer. Trying again at the next run.")
      return
    }
  }
}

export const config = {
  name: "reconcile-esewa-payments",
  schedule: "*/5 * * * *",
}
