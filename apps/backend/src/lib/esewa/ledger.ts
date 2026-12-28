import {
  checkStatus,
  formatAmount,
  ResolvedEsewaOptions,
} from "../../modules/esewa/lib"
import type EsewaPaymentsModuleService from "../../modules/esewa-payments/service"
import { EsewaPayment, isRefunded, needsAttention, nextCheckAt, retryAt } from "./rules"

type Ledger = EsewaPaymentsModuleService

/** Asks eSewa about a payment and records the answer. */
export async function refreshPayment(
  ledger: Ledger,
  options: ResolvedEsewaOptions,
  payment: EsewaPayment,
  timeoutMs?: number
): Promise<EsewaPayment> {
  const answer = await checkStatus(
    options,
    payment.total_amount,
    payment.id,
    timeoutMs
  )
  const next: EsewaPayment = {
    ...payment,
    status: answer.status ?? null,
    ref_id: answer.ref_id ?? answer.refId ?? payment.ref_id,
    checked_at: new Date(),
  }
  // Staff have sent the money back in eSewa's portal.
  if (
    needsAttention(payment) &&
    isRefunded(answer.status) &&
    answer.status !== payment.status
  ) {
    next.resolved_at = new Date()
    next.resolved_by = "eSewa"
    next.refund_due = "0"
  }
  next.next_check_at = nextCheckAt(next)

  const { id, status, ref_id, checked_at, next_check_at } = next
  await ledger.updateEsewaTransactions({
    id,
    status,
    ref_id,
    checked_at,
    next_check_at,
    ...(next.resolved_at !== payment.resolved_at
      ? {
          resolved_at: next.resolved_at,
          resolved_by: next.resolved_by,
          refund_due: next.refund_due,
        }
      : {}),
  } as any)
  return next
}

/** The payments that can still pay for a cart, newest first. */
export async function listOpenPayments(
  ledger: Ledger,
  options: ResolvedEsewaOptions,
  cartId: string
): Promise<EsewaPayment[]> {
  const payments = (await ledger.listEsewaTransactions(
    {
      cart_id: cartId,
      environment: options.environment,
      product_code: options.productCode,
      // Staff have dealt with the others, for example sent the money back.
      resolved_at: null,
    },
    { order: { created_at: "DESC" }, take: 20 }
  )) as unknown as EsewaPayment[]
  return payments
}

/** The payment that covers what is due: the exact amount, else the smallest. */
export const pickPayment = (payments: EsewaPayment[], due: string) =>
  payments
    .filter((p) => p.status === "COMPLETE" && Number(p.total_amount) >= Number(due))
    .sort((a, b) => Number(a.total_amount) - Number(b.total_amount))[0] as
    | EsewaPayment
    | undefined

/**
 * Finds the eSewa payment for a session. The customer can have paid an earlier
 * one of the same cart, so those count too. Never another cart's.
 */
export async function findPayment(
  ledger: Ledger,
  options: ResolvedEsewaOptions,
  session: { transactionUuid: string; cartId?: string; due: string }
): Promise<{ paid?: EsewaPayment; current: EsewaPayment }> {
  const payments = session.cartId
    ? await listOpenPayments(ledger, options, session.cartId)
    : ((await ledger.listEsewaTransactions({
        id: session.transactionUuid,
        cart_id: null,
        resolved_at: null,
      })) as unknown as EsewaPayment[])
  const recorded = payments.find((p) => p.id === session.transactionUuid)
  if (!recorded) {
    throw new Error(`eSewa: ${session.transactionUuid} is not a payment for this cart`)
  }

  const due = formatAmount(session.due)
  // A failed call for the current payment is thrown, never read as unpaid.
  const current = await refreshPayment(ledger, options, recorded)
  if (pickPayment([current], due)) {
    return { paid: current, current }
  }
  const earlier = await refreshAll(
    ledger,
    options,
    payments.filter((p) => p !== recorded && p.next_check_at)
  )
  return { paid: pickPayment(earlier, due), current }
}

/** Asks about several payments. Those eSewa gave no answer for are left out. */
export async function refreshAll(
  ledger: Ledger,
  options: ResolvedEsewaOptions,
  payments: EsewaPayment[],
  timeoutMs?: number,
  onError?: (error: Error) => void
): Promise<EsewaPayment[]> {
  const answers = await Promise.all(
    payments.map((payment) =>
      refreshPayment(ledger, options, payment, timeoutMs).catch(
        async (error) => {
          onError?.(error)
          // Later, so that others get their turn in the job.
          await ledger.updateEsewaTransactions({
            id: payment.id,
            next_check_at: retryAt(payment),
          })
        }
      )
    )
  )
  return answers.filter((payment) => !!payment)
}

/**
 * When placing an order fails after the payment was confirmed, Medusa "refunds"
 * it and starts a new session for the same cart. No money moved, so the payment
 * can still pay for that cart. Once there is an order, a refund is a real one.
 */
export async function dropUndoneRefunds(ledger: Ledger, cartId: string) {
  const undone = await ledger.listEsewaTransactions({
    cart_id: cartId,
    order_id: null,
    problem: "refund",
    resolved_at: null,
  })
  if (undone.length) {
    await ledger.updateEsewaTransactions(
      undone.map(({ id }) => ({
        id,
        refund_due: "0",
        problem: null,
        next_check_at: new Date(),
      }))
    )
  }
}
