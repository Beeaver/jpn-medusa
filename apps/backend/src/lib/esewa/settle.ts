import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  completeCartWorkflow,
  createPaymentSessionsWorkflow,
  refreshPaymentCollectionForCartWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  ESEWA_PROVIDER_ID,
  esewaOptions,
  formatAmount,
} from "../../modules/esewa/lib"
import { ESEWA_PAYMENTS_MODULE } from "../../modules/esewa-payments"
import type EsewaPaymentsModuleService from "../../modules/esewa-payments/service"
import { listOpenPayments, pickPayment, refreshAll } from "./ledger"
import { EsewaPayment, nextCheckAt, Problem, PROBLEM_TITLES } from "./rules"

/**
 * - none: nothing was paid on eSewa for this cart
 * - ordered: the cart is an order now, or was one already
 * - short: paid, but less than the bag costs now
 * - failed: paid, but the order could not be placed
 * - unknown: eSewa did not answer for every payment
 */
export type SettleResult = "none" | "ordered" | "short" | "failed" | "unknown"

type OrderPayment = {
  amount: number
  provider_id: string
  data?: Record<string, unknown> | null
}

export const getLedger = (container: MedusaContainer) =>
  container.resolve<EsewaPaymentsModuleService>(ESEWA_PAYMENTS_MODULE)

const money = (amount: unknown) =>
  `NPR ${Number(amount).toLocaleString("en-US")}`

/** Records what staff have to sort out, and tells them once in the admin. */
async function report(
  container: MedusaContainer,
  payment: EsewaPayment,
  problem: Problem,
  detail: string
) {
  const next = { ...payment, problem, problem_detail: detail }
  await getLedger(container).updateEsewaTransactions({
    id: payment.id,
    order_id: payment.order_id,
    problem,
    problem_detail: detail,
    next_check_at: nextCheckAt(next),
  } as any)
  if (payment.problem === problem) {
    return
  }
  await container.resolve(Modules.NOTIFICATION).createNotifications({
    to: "",
    channel: "feed",
    template: "admin-ui",
    data: {
      title: PROBLEM_TITLES[problem],
      description: `${money(payment.total_amount)}, eSewa code ${
        payment.ref_id ?? "unknown"
      }. Open "eSewa payments" for what to do.`,
    },
  })
}

async function findOrder(container: MedusaContainer, cartId: string) {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order_cart",
      fields: [
        "order_id",
        "order.payment_collections.payments.amount",
        "order.payment_collections.payments.provider_id",
        "order.payment_collections.payments.data",
      ],
      filters: { cart_id: cartId },
    })
  const [link] = data as any[]
  if (!link?.order_id) {
    return
  }
  const payments: OrderPayment[] = (link.order?.payment_collections ?? [])
    .flatMap((collection: any) => collection?.payments ?? [])
    .filter(Boolean)
  return { id: link.order_id as string, payments }
}

/** Notes which payment paid the order, and reports the money that did not. */
async function assignOrder(
  container: MedusaContainer,
  order: NonNullable<Awaited<ReturnType<typeof findOrder>>>,
  payments: EsewaPayment[]
) {
  const ledger = getLedger(container)
  for (const payment of payments) {
    if (payment.resolved_at) {
      continue
    }
    const paidOrder = order.payments.find(
      ({ provider_id, data }) =>
        provider_id === ESEWA_PROVIDER_ID &&
        data?.paid_transaction_uuid === payment.id
    )
    // A refund to make stays on the list whatever else happens.
    const problem = payment.problem === "refund" ? "refund" : null
    const next = {
      ...payment,
      order_id: order.id,
      problem,
      problem_detail: problem ? payment.problem_detail : null,
    }
    const overpaid = paidOrder
      ? Number(payment.total_amount) - Number(formatAmount(paidOrder.amount))
      : 0

    if (problem || payment.status !== "COMPLETE" || (paidOrder && overpaid <= 0)) {
      await ledger.updateEsewaTransactions({
        id: payment.id,
        order_id: order.id,
        problem: next.problem,
        problem_detail: next.problem_detail,
        next_check_at: nextCheckAt(next),
      } as any)
    } else if (paidOrder) {
      await report(
        container,
        { ...payment, order_id: order.id },
        "over",
        `The order cost ${money(paidOrder.amount)}. Send ${money(
          overpaid
        )} back.`
      )
    } else {
      await report(
        container,
        { ...payment, order_id: order.id },
        "extra",
        "The order was placed with another payment. Send this one back, or keep it if the other was cash that is not collected yet."
      )
    }
  }
}

/** After an order is placed: links its eSewa payments, without asking eSewa. */
export async function linkOrder(container: MedusaContainer, cartId: string) {
  const payments = await listOpenPayments(
    getLedger(container),
    esewaOptions(),
    cartId
  )
  const order = payments.length && (await findOrder(container, cartId))
  if (order) {
    await assignOrder(container, order, payments)
  }
}

/** Makes sure the cart's payment session is one of eSewa's, for its total. */
async function ensureSession(container: MedusaContainer, cartId: string) {
  await refreshPaymentCollectionForCartWorkflow(container).run({
    input: { cart_id: cartId },
  })
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "cart",
      fields: [
        "metadata",
        "payment_collection.id",
        "payment_collection.amount",
        "payment_collection.payment_sessions.provider_id",
        "payment_collection.payment_sessions.status",
        "payment_collection.payment_sessions.amount",
      ],
      filters: { id: cartId },
    })
  const cart = data[0] as any
  const collection = cart.payment_collection
  const isReady = collection?.payment_sessions?.some(
    (session: any) =>
      session?.provider_id === ESEWA_PROVIDER_ID &&
      session.status === "pending" &&
      Number(session.amount) === Number(collection.amount)
  )
  if (collection && !isReady) {
    await createPaymentSessionsWorkflow(container).run({
      input: {
        payment_collection_id: collection.id,
        provider_id: ESEWA_PROVIDER_ID,
        data: { cart_id: cartId, channel: cart.metadata?.channel },
      },
    })
  }
}

/**
 * Asks eSewa about a cart's payments and places the order if one covers it.
 * Placing it runs the provider's authorizePayment, which checks eSewa again.
 * Safe to repeat and to run while the customer comes back.
 */
export async function settleCart(
  container: MedusaContainer,
  cartId: string,
  timeoutMs?: number
): Promise<SettleResult> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const ledger = getLedger(container)
  const options = esewaOptions()

  let order = await findOrder(container, cartId)
  // Without an answer left to get, only an order is news.
  const open = (await listOpenPayments(ledger, options, cartId)).filter(
    (payment) => payment.next_check_at
  )
  let failures = 0
  const payments = await refreshAll(ledger, options, open, timeoutMs, (error) => {
    failures++
    logger.warn(`eSewa: cart ${cartId}: ${error.message}`)
  })

  if (order) {
    await assignOrder(container, order, payments)
    return "ordered"
  }

  const paid = payments.filter((payment) => payment.status === "COMPLETE")
  if (!paid.length) {
    return failures ? "unknown" : "none"
  }

  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({ entity: "cart", fields: ["id", "total"], filters: { id: cartId } })
  const total = Number((data[0] as any)?.total ?? 0)
  const payment = total > 0 ? pickPayment(paid, formatAmount(total)) : undefined

  if (total > 0 && !payment) {
    for (const short of paid) {
      await report(
        container,
        short,
        "short",
        `The bag now costs ${money(total)}. Send the money back, or agree on the rest with the customer.`
      )
    }
    return "short"
  }

  try {
    if (!payment) {
      throw new Error("The bag is empty")
    }
    await ensureSession(container, cartId)
    const { result } = await completeCartWorkflow(container).run({
      input: { id: cartId },
    })
    logger.info(`eSewa: cart ${cartId} is order ${result.id}, paid on ${payment.id}`)
  } catch (error) {
    // The customer may have come back in the meantime.
    order = await findOrder(container, cartId)
    if (!order) {
      const reason = (error as Error).message
      logger.error(`eSewa: cart ${cartId} is paid but not ordered: ${reason}`)
      for (const one of paid) {
        await report(
          container,
          one,
          "no_order",
          `${reason.replace(/\.?$/, ".")} The shop keeps trying. If it can't be solved, send the money back.`
        )
      }
      return "failed"
    }
  }

  order ??= await findOrder(container, cartId)
  if (order) {
    await assignOrder(container, order, payments)
  }
  return "ordered"
}
