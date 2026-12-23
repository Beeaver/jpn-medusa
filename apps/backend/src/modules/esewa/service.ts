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
  checkStatus,
  EsewaOptions,
  formatAmount,
  mapStatus,
  newTransactionUuid,
  resolveOptions,
  ResolvedEsewaOptions,
} from "./lib"

type InjectedDependencies = {
  logger: Logger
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
 * eSewa has no public refund API: refunds are made in the eSewa merchant
 * portal and only recorded in Medusa.
 */
class EsewaProviderService extends AbstractPaymentProvider<EsewaOptions> {
  static identifier = "esewa"

  protected logger_: Logger
  protected options_: ResolvedEsewaOptions

  static validateOptions(options: Record<string, unknown>): void {
    resolveOptions(options as EsewaOptions)
  }

  constructor(container: InjectedDependencies, options: EsewaOptions) {
    super(container, options)
    this.logger_ = container.logger
    this.options_ = resolveOptions(options)
  }

  private session(
    amount: unknown,
    previous: Record<string, unknown> = {}
  ): Record<string, unknown> {
    const totalAmount = formatAmount(amount)
    const transactionUuid = newTransactionUuid()
    const cartId =
      typeof previous.cart_id === "string" ? previous.cart_id : undefined
    const channel =
      typeof previous.channel === "string" && /^[a-z0-9-]+$/.test(previous.channel)
        ? previous.channel
        : undefined

    return {
      ...previous,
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

  private requireTransaction(data?: Record<string, unknown>) {
    const transactionUuid = data?.transaction_uuid
    const totalAmount = data?.total_amount

    if (typeof transactionUuid !== "string" || typeof totalAmount !== "string") {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "eSewa: payment session has no transaction"
      )
    }

    return { transactionUuid, totalAmount }
  }

  async initiatePayment(
    input: InitiatePaymentInput
  ): Promise<InitiatePaymentOutput> {
    const data = this.session(input.amount, input.data ?? {})

    return {
      id: data.transaction_uuid as string,
      data,
      status: "pending",
    }
  }

  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    // A new amount needs a new signature and a fresh transaction_uuid.
    return { data: this.session(input.amount, input.data ?? {}), status: "pending" }
  }

  async authorizePayment(
    input: AuthorizePaymentInput
  ): Promise<AuthorizePaymentOutput> {
    const { transactionUuid, totalAmount } = this.requireTransaction(input.data)
    const result = await checkStatus(this.options_, totalAmount, transactionUuid)
    const status = mapStatus(result.status)

    if (status !== "captured") {
      this.logger_.warn(
        `eSewa: transaction ${transactionUuid} is ${result.status ?? "unknown"}`
      )
    }

    return {
      status,
      data: {
        ...input.data,
        esewa_status: result.status,
        esewa_ref_id: result.ref_id ?? result.refId ?? null,
      },
    }
  }

  async getPaymentStatus(
    input: GetPaymentStatusInput
  ): Promise<GetPaymentStatusOutput> {
    const { transactionUuid, totalAmount } = this.requireTransaction(input.data)
    const result = await checkStatus(this.options_, totalAmount, transactionUuid)

    return {
      status: mapStatus(result.status),
      data: { ...input.data, esewa_status: result.status },
    }
  }

  async retrievePayment(
    input: RetrievePaymentInput
  ): Promise<RetrievePaymentOutput> {
    const { transactionUuid, totalAmount } = this.requireTransaction(input.data)
    const result = await checkStatus(this.options_, totalAmount, transactionUuid)

    return { data: { ...input.data, esewa_status: result.status } }
  }

  async capturePayment(
    input: CapturePaymentInput
  ): Promise<CapturePaymentOutput> {
    // eSewa settles immediately; authorization already confirmed COMPLETE.
    return { data: input.data }
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    this.logger_.info(
      `eSewa: refund of ${String(input.amount)} for ${String(
        input.data?.transaction_uuid
      )} recorded; complete it in the eSewa merchant portal`
    )

    return {
      data: {
        ...input.data,
        manual_refund_required: true,
      },
    }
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
