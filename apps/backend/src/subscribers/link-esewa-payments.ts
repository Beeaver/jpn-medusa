import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { linkOrder } from "../lib/esewa/settle"

/** Notes on the eSewa payment which order it paid for. */
export default async function linkEsewaPaymentsHandler({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order_cart",
      fields: ["cart_id"],
      filters: { order_id: event.data.id },
    })
  const cartId = (data[0] as { cart_id?: string } | undefined)?.cart_id
  if (cartId) {
    await linkOrder(container, cartId)
  }
}

export const config: SubscriberConfig = { event: "order.placed" }
