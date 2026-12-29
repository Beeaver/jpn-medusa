import { model } from "@medusajs/framework/utils"

/**
 * Every payment the shop has started on eSewa. Medusa deletes a payment
 * session when the bag or the payment method changes, but the customer can
 * still pay on eSewa's page, so this record outlives the session.
 */
const EsewaTransaction = model
  .define("esewa_transaction", {
    /** eSewa's transaction_uuid. */
    id: model.id().primaryKey(),
    /** The only cart, and so the only order, this can pay for. */
    cart_id: model.text().nullable(),
    order_id: model.text().nullable(),
    /** As sent to eSewa, which only finds it by the exact amount. */
    total_amount: model.text(),
    environment: model.text(),
    product_code: model.text(),
    /** What eSewa last said. Empty until the first check. */
    status: model.text().nullable(),
    ref_id: model.text().nullable(),
    checked_at: model.dateTime().nullable(),
    /** Empty when there is nothing left to ask eSewa. */
    next_check_at: model.dateTime().nullable(),
    /** What staff have to sort out. See lib/esewa/rules.ts. */
    problem: model.text().nullable(),
    problem_detail: model.text().nullable(),
    /** Refunded in Medusa, not yet sent back in eSewa's merchant portal. */
    refund_due: model.text().default("0"),
    resolved_at: model.dateTime().nullable(),
    resolved_by: model.text().nullable(),
  })
  .indexes([
    { on: ["cart_id"] },
    { on: ["order_id"] },
    { on: ["next_check_at"] },
  ])

export default EsewaTransaction
