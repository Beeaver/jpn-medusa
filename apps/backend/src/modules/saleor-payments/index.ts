import type {
  AuthorizePaymentOutput,
  CancelPaymentInput,
  CancelPaymentOutput,
  CapturePaymentInput,
  CapturePaymentOutput,
  DeletePaymentInput,
  DeletePaymentOutput,
  GetPaymentStatusOutput,
  InitiatePaymentOutput,
  ProviderWebhookPayload,
  RefundPaymentInput,
  RefundPaymentOutput,
  RetrievePaymentOutput,
  UpdatePaymentOutput,
  WebhookActionResult,
} from "@medusajs/framework/types"
import {
  AbstractPaymentProvider,
  MedusaError,
  ModuleProvider,
  Modules,
} from "@medusajs/framework/utils"
import { PAYMENT_METHODS } from "./methods"

const notForNewPayments = () =>
  new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    "This method only labels payments imported from Saleor."
  )

/**
 * Labels for how imported orders were paid. They contact nobody: a refund is
 * recorded in Medusa and the money has to be sent back by hand. They can't
 * take new payments, whatever region they are switched on for.
 */
const labelFor = (method: string) =>
  class extends AbstractPaymentProvider {
    static identifier = method

    constructor(container: Record<string, unknown>, options: Record<string, unknown>) {
      super(container, options)
    }

    async initiatePayment(): Promise<InitiatePaymentOutput> {
      throw notForNewPayments()
    }
    async authorizePayment(): Promise<AuthorizePaymentOutput> {
      throw notForNewPayments()
    }
    async updatePayment(): Promise<UpdatePaymentOutput> {
      throw notForNewPayments()
    }
    async capturePayment({ data }: CapturePaymentInput): Promise<CapturePaymentOutput> {
      return { data }
    }
    async refundPayment({ data }: RefundPaymentInput): Promise<RefundPaymentOutput> {
      return { data }
    }
    async cancelPayment({ data }: CancelPaymentInput): Promise<CancelPaymentOutput> {
      return { data }
    }
    async deletePayment({ data }: DeletePaymentInput): Promise<DeletePaymentOutput> {
      return { data }
    }
    async retrievePayment(): Promise<RetrievePaymentOutput> {
      return { data: {} }
    }
    async getPaymentStatus(): Promise<GetPaymentStatusOutput> {
      return { status: "captured" }
    }
    async getWebhookActionAndData(
      _: ProviderWebhookPayload["payload"]
    ): Promise<WebhookActionResult> {
      return { action: "not_supported" }
    }
  }

export default ModuleProvider(Modules.PAYMENT, {
  services: Object.keys(PAYMENT_METHODS).map(labelFor),
})
