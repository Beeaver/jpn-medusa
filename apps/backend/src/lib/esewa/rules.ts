/** Rules for payments made on eSewa. Pure, so they can be tested alone. */

export type EsewaPayment = {
  id: string
  cart_id: string | null
  order_id: string | null
  total_amount: string
  environment: string
  product_code: string
  status: string | null
  ref_id: string | null
  checked_at: Date | string | null
  next_check_at: Date | string | null
  problem: string | null
  problem_detail: string | null
  refund_due: string
  resolved_at: Date | string | null
  resolved_by: string | null
  created_at: Date | string
}

/**
 * What staff have to sort out:
 * - no_order: paid, but the order could not be placed
 * - short: paid less than the bag now costs, so no order was placed
 * - extra: the order was already paid for another way
 * - over: paid more than the order costs
 * - refund: refunded in Medusa, to be sent back in eSewa's portal
 */
export type Problem = "no_order" | "short" | "extra" | "over" | "refund"

export const PROBLEM_TITLES: Record<Problem, string> = {
  no_order: "Paid on eSewa, but there is no order",
  short: "Paid too little on eSewa",
  extra: "Order paid twice",
  over: "Paid too much on eSewa",
  refund: "Refund to make on eSewa",
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** Leaves the customer time to pay and come back by themselves. */
export const firstCheckAt = (now = Date.now()) => new Date(now + 5 * MINUTE)

export const isRefunded = (status?: string | null) =>
  status === "FULL_REFUND" || status === "PARTIAL_REFUND"

/** Whether staff still have something to do for this payment. */
export const needsAttention = (
  payment: Pick<EsewaPayment, "problem" | "resolved_at">
) => !!payment.problem && !payment.resolved_at

/** When to ask eSewa again, or null when the answer can't change any more. */
export function nextCheckAt(
  payment: Pick<
    EsewaPayment,
    "status" | "order_id" | "problem" | "resolved_at" | "created_at"
  >,
  now = Date.now()
): Date | null {
  const age = now - new Date(payment.created_at).getTime()

  if (age > 14 * DAY || payment.resolved_at) {
    return null
  }
  if (payment.status === "COMPLETE") {
    // Try the order again soon; notice a refund made in the portal later.
    return payment.order_id
      ? payment.problem
        ? new Date(now + HOUR)
        : null
      : new Date(now + (age < DAY ? 5 * MINUTE : HOUR))
  }
  if (isRefunded(payment.status)) {
    return payment.problem ? new Date(now + HOUR) : null
  }
  // eSewa ends an unpaid payment after some minutes. Two hours is ample.
  if (age < 2 * HOUR) {
    return new Date(now + 5 * MINUTE)
  }
  return payment.status === "CANCELED" || payment.status === "NOT_FOUND"
    ? null
    : new Date(now + HOUR)
}

/** When to ask again after eSewa gave no answer. */
export const retryAt = (
  payment: Pick<EsewaPayment, "created_at">,
  now = Date.now()
) =>
  now - new Date(payment.created_at).getTime() > 14 * DAY
    ? null
    : new Date(now + 10 * MINUTE)

/** A refund made in Medusa, on top of what is still to be sent back. */
export const addRefund = (
  payment: Pick<EsewaPayment, "refund_due" | "resolved_at">,
  amount: number
) => ({
  refund_due: String(
    Math.round(
      ((payment.resolved_at ? 0 : Number(payment.refund_due)) + amount) * 100
    ) / 100
  ),
  problem: "refund" satisfies Problem,
  problem_detail: null,
  resolved_at: null,
  resolved_by: null,
  // Notices when the money has been sent back.
  next_check_at: new Date(Date.now() + HOUR),
})
