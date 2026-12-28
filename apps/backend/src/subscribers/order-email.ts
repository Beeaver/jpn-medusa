import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { sendOrderEmail } from "../lib/order-email/send"

/** Imported orders send no event, so only new orders get an email. */
export default async function orderEmailHandler({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  await sendOrderEmail(container, event.data.id)
}

export const config: SubscriberConfig = { event: "order.placed" }
