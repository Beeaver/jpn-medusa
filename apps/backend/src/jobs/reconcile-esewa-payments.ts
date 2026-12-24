import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { completeCartWorkflow } from "@medusajs/medusa/core-flows"
import { findPaidTransaction, resolveOptions } from "../modules/esewa/lib"

const ESEWA_PROVIDER_ID = "pp_esewa_esewa"
/** Leave the browser's own return time to finish first. */
const MIN_AGE_MS = 5 * 60 * 1000
/** eSewa sessions older than this are not checked again. */
const MAX_AGE_MS = 48 * 60 * 60 * 1000

type CartRow = {
  id: string
  updated_at: string | Date
  payment_collection?: {
    payment_sessions?: Array<{
      provider_id: string
      status: string
      data?: Record<string, unknown> | null
    } | null> | null
  } | null
}

/**
 * eSewa has no webhook: an order is normally placed when the customer's
 * browser comes back to the storefront. If they pay and close the tab, the
 * cart stays open. This job finds open carts with a pending eSewa session,
 * asks eSewa whether any of the session's transactions is COMPLETE, and
 * completes those carts. Completing runs the provider's authorizePayment,
 * which checks eSewa again, so nothing is placed on this job's word alone.
 */
export default async function reconcileEsewaPayments(container: MedusaContainer) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const options = resolveOptions({
    productCode: process.env.ESEWA_PRODUCT_CODE,
    secretKey: process.env.ESEWA_SECRET_KEY,
    environment: process.env.ESEWA_ENVIRONMENT || "test",
    storefrontUrl: process.env.STOREFRONT_URL,
  })

  const now = Date.now()
  const { data: carts } = await query.graph({
    entity: "cart",
    fields: [
      "id",
      "updated_at",
      "payment_collection.payment_sessions.provider_id",
      "payment_collection.payment_sessions.status",
      "payment_collection.payment_sessions.data",
    ],
    filters: {
      completed_at: null,
      updated_at: { $gte: new Date(now - MAX_AGE_MS) },
    },
  })

  let completed = 0

  for (const cart of carts as CartRow[]) {
    if (now - new Date(cart.updated_at).getTime() < MIN_AGE_MS) {
      continue
    }

    const session = cart.payment_collection?.payment_sessions?.find(
      (s) => s?.provider_id === ESEWA_PROVIDER_ID && s.status === "pending"
    )

    if (!session?.data) {
      continue
    }

    try {
      const found = await findPaidTransaction(options, session.data)

      if (found.kind === "unpaid") {
        continue
      }

      if (found.kind === "underpaid") {
        logger.error(
          `eSewa reconcile: cart ${cart.id} paid ${found.transaction.total_amount} ` +
            `on ${found.transaction.transaction_uuid}, less than due; refund it in the eSewa portal`
        )
        continue
      }

      const { result } = await completeCartWorkflow(container).run({
        input: { id: cart.id },
      })
      completed++
      logger.info(
        `eSewa reconcile: completed cart ${cart.id} (order ${result.id}) ` +
          `paid on ${found.transaction.transaction_uuid}`
      )
    } catch (e) {
      logger.warn(
        `eSewa reconcile: cart ${cart.id}: ${(e as Error).message}`
      )
    }
  }

  if (completed) {
    logger.info(`eSewa reconcile: ${completed} cart(s) completed`)
  }
}

export const config = {
  name: "reconcile-esewa-payments",
  schedule: "*/10 * * * *",
}
