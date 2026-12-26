import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { Modules } from "@medusajs/framework/utils"
import { rememberAddress } from "../lib/email-sign-in/account"

/** A signed-in customer's first order fills in their next checkout. */
export default async function rememberAddressHandler({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  const order = await container
    .resolve(Modules.ORDER)
    .retrieveOrder(event.data.id, { select: ["id", "customer_id"] })
  if (!order.customer_id) {
    return
  }
  const [account] = await container
    .resolve(Modules.CUSTOMER)
    .listCustomers({ id: order.customer_id, has_account: true })
  if (account) {
    await rememberAddress(container, account.id)
  }
}

export const config: SubscriberConfig = { event: "order.placed" }
