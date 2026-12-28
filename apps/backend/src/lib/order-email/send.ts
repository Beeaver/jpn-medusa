import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { canSendEmail } from "../email/layout"
import { PRINT_KEY, type JerseyPrint } from "../jersey-options/print"
import { orderEmail, type OrderEmailLine } from "./email"

const FIELDS = [
  "id",
  "display_id",
  "email",
  "no_notification",
  "currency_code",
  "metadata",
  "total",
  "discount_total",
  "original_item_total",
  "original_shipping_total",
  "items.*",
  "items.original_total",
  "shipping_address.*",
  "shipping_methods.name",
  "payment_collections.captured_amount",
]

const isText = (value: unknown): value is string => typeof value === "string" && !!value.trim()

function details(item: any): string[] {
  const print = item.metadata?.[PRINT_KEY] as JerseyPrint | undefined
  const team = item.metadata?.team_name
  return [
    isText(item.variant_title) ? `Size ${item.variant_title}` : "",
    print ? `Print: ${[print.name, print.number].filter(Boolean).join(" ")}` : "",
    isText(team) ? `Team: ${team}` : "",
  ].filter(Boolean)
}

/**
 * Tells the customer that their order arrived. Never throws: the order stands,
 * whether or not the email goes out.
 */
export async function sendOrderEmail(container: MedusaContainer, id: string): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    const { data } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({ entity: "order", fields: FIELDS, filters: { id } })
    // Amounts are BigNumber objects until they are serialised.
    const order = JSON.parse(JSON.stringify(data[0] ?? null))
    if (!order?.email || order.no_notification || order.metadata?.saleor_id) {
      return
    }
    if (!canSendEmail()) {
      logger.warn(`Order ${order.display_id}: no email sent, because SMTP is not set up`)
      return
    }

    const address = order.shipping_address ?? {}
    const method = order.shipping_methods?.[0]?.name ?? ""
    const paid = (order.payment_collections ?? []).reduce(
      (sum: number, c: any) => sum + Number(c.captured_amount ?? 0),
      0
    )
    const lines: OrderEmailLine[] = order.items.map((item: any) => ({
      title: item.product_title || item.title,
      details: details(item),
      quantity: Number(item.quantity),
      total: Number(item.original_total),
    }))

    await container.resolve(Modules.NOTIFICATION).createNotifications({
      to: order.email,
      channel: "email",
      template: "order-placed",
      resource_id: order.id,
      resource_type: "order",
      // Events can arrive twice.
      idempotency_key: `order-placed-${order.id}`,
      content: orderEmail({
        number: order.display_id,
        link: new URL(
          `/order/${order.id}/confirmed`,
          process.env.STOREFRONT_URL || "http://localhost:8000"
        ).toString(),
        currency: order.currency_code,
        lines,
        items: Number(order.original_item_total),
        discount: Number(order.discount_total),
        delivery: Number(order.original_shipping_total),
        total: Number(order.total),
        isPickup: /pick[\s-]?up/i.test(method),
        method,
        address: [
          [address.first_name, address.last_name].filter(isText).join(" "),
          address.address_1,
          address.address_2,
          [address.city, address.province].filter(isText).join(", "),
          address.phone,
        ].filter(isText),
        payment: paid >= Number(order.total) && paid > 0 ? "paid" : "due",
      }),
    })
  } catch (error) {
    logger.error(`Could not email about order ${id}: ${(error as Error).message}`)
  }
}
