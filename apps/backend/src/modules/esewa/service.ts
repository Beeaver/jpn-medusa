import { AbstractPaymentProvider, MedusaError } from "@medusajs/framework/utils"
import type {
  AuthorizePaymentInput,
  AuthorizePaymentOutput,
  CancelPaymentInput,
  CancelPaymentOutput,
  CapturePaymentInput,
  CapturePaymentOutput,
  DeletePaymentInput,
  DeletePaymentOutput,
  GetPaymentStatusInput,
  GetPaymentStatusOutput,
  InitiatePaymentInput,
  InitiatePaymentOutput,
  Logger,
  ProviderWebhookPayload,
  RefundPaymentInput,
  RefundPaymentOutput,
  RetrievePaymentInput,
  RetrievePaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
  WebhookActionResult,
} from "@medusajs/framework/types"
import {
  buildFormFields,
  EsewaOptions,
  formatAmount,
  mapStatus,
  newTransactionUuid,
  resolveOptions,
  ResolvedEsewaOptions,
} from "./lib"
import { dropUndoneRefunds, findPayment } from "../../lib/esewa/ledger"
import { addRefund, firstCheckAt } from "../../lib/esewa/rules"
import type EsewaPaymentsModuleService from "../esewa-payments/service"

type InjectedDependencies = {
  logger: Logger
  /** A dependency of the payment module in medusa-config.ts. */
  esewaPayments: EsewaPaymentsModuleService
}

/**
 * eSewa ePay v2 payment provider.
 *
 * Flow: the storefront starts a session (passing { cart_id, channel }),
 * posts the signed form in session.data.form_fields to session.data.form_url,
 * eSewa redirects back to /api/esewa/success/:cartId/:channel, and the storefront
 * completes the cart. Completing the cart calls authorizePayment, which asks
 * eSewa's status API whether the transaction is COMPLETE before the order is
 * created, so a forged redirect cannot create a paid order.
 *
 * Every transaction is recorded in the esewa-payments module with its cart, and
 * pays for that cart only. The cart id in the session data comes from the
 * server (lib/esewa/guard.ts) and transaction ids are made here, so a customer
 * cannot use one payment for a second order.
 *
 * eSewa has no public refund API: refunds are made in the eSewa merchant
 * portal and only recorded in Medusa.
 */
class EsewaProviderService extends AbstractPaymentProvider<EsewaOptions> {
  static identifier = "esewa"

  protected logger_: Logger
  protected options_: ResolvedEsewaOptions
  protected container_: InjectedDependencies

  static validateOptions(options: Record<string, unknown>): void {
    resolveOptions(options as EsewaOptions)
  }

  constructor(container: InjectedDependencies, options: EsewaOptions) {
    super(container, options)
    this.logger_ = container.logger
    this.container_ = container
    this.options_ = resolveOptions(options)
  }

  /** Starts and records a transaction. Nothing the customer sent is kept. */
  private async session(
    amount: unknown,
    input: Record<string, unknown> = {}
  ): Promise<Record<string, unknown>> {
    const totalAmount = formatAmount(amount)
    const cartId = typeof input.cart_id === "string" ? input.cart_id : undefined
    const channel =
      typeof input.channel === "string" && /^[a-z0-9-]+$/.test(input.channel)
        ? input.channel
        : undefined
    const transactionUuid = newTransactionUuid()
    const ledger = this.container_.esewaPayments

    if (cartId) {
      await dropUndoneRefunds(ledger, cartId)
    }
    await ledger.createEsewaTransactions({
      id: transactionUuid,
      cart_id: cartId ?? null,
      total_amount: totalAmount,
      environment: this.options_.environment,
      product_code: this.options_.productCode,
      next_check_at: cartId ? firstCheckAt() : null,
    })

    return {
      ...(cartId ? { cart_id: cartId } : {}),
      ...(channel ? { channel } : {}),
      ...(input.session_id ? { session_id: input.session_id } : {}),
      transaction_uuid: transactionUuid,
      total_amount: totalAmount,
      product_code: this.options_.productCode,
      environment: this.options_.environment,
      form_url: this.options_.formUrl,
      form_fields: buildFormFields({
        totalAmount,
        transactionUuid,
        cartId,
        channel,
        options: this.options_,
      }),
    }
  }

  async initiatePayment(
    input: InitiatePaymentInput
  ): Promise<InitiatePaymentOutput> {
    const data = await this.session(input.amount, input.data)

    return {
      id: data.transaction_uuid as string,
      data,
      status: "pending",
    }
  }

  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    const data = input.data ?? {}
    // Same amount: keep the transaction the customer may be paying.
    return data.transaction_uuid &&
      data.total_amount === formatAmount(input.amount)
      ? { data, status: "pending" }
      : { data: await this.session(input.amount, data), status: "pending" }
  }

  private find(data: Record<string, unknown> = {}) {
    const { transaction_uuid, total_amount, cart_id } = data
    if (typeof transaction_uuid !== "string" || typeof total_amount !== "string") {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "eSewa: payment session has no transaction"
      )
    }
    return findPayment(this.container_.esewaPayments, this.options_, {
      transactionUuid: transaction_uuid,
      cartId: typeof cart_id === "string" ? cart_id : undefined,
      due: total_amount,
    })
  }

  async authorizePayment(
    input: AuthorizePaymentInput
  ): Promise<AuthorizePaymentOutput> {
    const data = input.data ?? {}
    const { paid, current } = await this.find(data)

    if (!paid) {
      this.logger_.warn(
        `eSewa: transaction ${String(data.transaction_uuid)} is ${current.status}`
      )
      // Paid by an earlier, lower total only: no order either.
      return {
        status: current.status === "COMPLETE" ? "error" : mapStatus(current.status ?? undefined),
        data: { ...data, esewa_status: current.status },
      }
    }

    return {
      status: "captured",
      data: {
        ...data,
        esewa_status: paid.status,
        esewa_ref_id: paid.ref_id,
        paid_transaction_uuid: paid.id,
        paid_total_amount: paid.total_amount,
      },
    }
  }

  async getPaymentStatus(
    input: GetPaymentStatusInput
  ): Promise<GetPaymentStatusOutput> {
    const { paid, current } = await this.find(input.data)

    return {
      status: paid ? "captured" : mapStatus(current.status ?? undefined),
      data: { ...input.data, esewa_status: (paid ?? current).status },
    }
  }

  async retrievePayment(
    input: RetrievePaymentInput
  ): Promise<RetrievePaymentOutput> {
    const { paid, current } = await this.find(input.data)

    return {
      data: { ...input.data, esewa_status: (paid ?? current).status },
    }
  }

  async capturePayment(
    input: CapturePaymentInput
  ): Promise<CapturePaymentOutput> {
    // eSewa settles immediately; authorization already confirmed COMPLETE.
    return { data: input.data }
  }

  /** Only recorded: staff send the money back in eSewa's merchant portal. */
  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    const id = input.data?.paid_transaction_uuid
    if (typeof id === "string") {
      const ledger = this.container_.esewaPayments
      const [payment] = await ledger.listEsewaTransactions({ id })
      if (payment) {
        await ledger.updateEsewaTransactions({
          id,
          ...addRefund(payment, Number(formatAmount(input.amount))),
        })
      }
    }

    return { data: input.data }
  }

  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    return { data: input.data }
  }

  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    return { data: input.data }
  }

  async getWebhookActionAndData(
    _payload: ProviderWebhookPayload["payload"]
  ): Promise<WebhookActionResult> {
    // eSewa ePay v2 does not send server-to-server webhooks.
    return { action: "not_supported" }
  }
}

export default EsewaProviderService
