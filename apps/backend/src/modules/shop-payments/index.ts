import type {
  AuthorizePaymentOutput,
  CancelPaymentInput,
  CancelPaymentOutput,
  CapturePaymentInput,
  CapturePaymentOutput,
  DeletePaymentInput,
  DeletePaymentOutput,
  GetPaymentStatusOutput,
  InitiatePaymentInput,
  InitiatePaymentOutput,
  RefundPaymentInput,
  RefundPaymentOutput,
  RetrievePaymentInput,
  RetrievePaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
  WebhookActionResult,
} from "@medusajs/framework/types"
import {
  AbstractPaymentProvider,
  MedusaError,
  ModuleProvider,
  Modules,
} from "@medusajs/framework/utils"
import { PAYMENT_METHODS } from "../../lib/in-store-sales/shared"

/** Set by the in-store sale workflow. The Store API can't set the context. */
export const AT_THE_COUNTER = { at_the_counter: true }

/**
 * Money staff took at the counter. Nobody is contacted: a payment and a refund
 * are only recorded. Refused for anything but an in-store sale, so a website
 * order can't be marked as paid with it, whatever region it is switched on for.
 */
const recorderFor = (method: string) =>
  class extends AbstractPaymentProvider {
    static identifier = method

    constructor(container: Record<string, unknown>, options: Record<string, unknown>) {
      super(container, options)
    }

    async initiatePayment({ context }: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
      if (!(context as Partial<typeof AT_THE_COUNTER>)?.at_the_counter) {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "This method is only for sales recorded in the shop."
        )
      }
      return { id: `${method}_at_the_counter`, data: {} }
    }
    async authorizePayment(): Promise<AuthorizePaymentOutput> {
      return { status: "authorized", data: {} }
    }
    async updatePayment({ data }: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
      return { data }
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
    async retrievePayment({ data }: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
      return { data }
    }
    async getPaymentStatus(): Promise<GetPaymentStatusOutput> {
      return { status: "captured" }
    }
    async getWebhookActionAndData(): Promise<WebhookActionResult> {
      return { action: "not_supported" }
    }
  }

export default ModuleProvider(Modules.PAYMENT, {
  services: Object.keys(PAYMENT_METHODS).map(recorderFor),
})
