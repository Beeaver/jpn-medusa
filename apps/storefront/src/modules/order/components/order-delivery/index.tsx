import { isPickupOrder } from "@lib/util/order"
import { HttpTypes } from "@medusajs/types"

/** Where the order goes, or who collects it. */
export default function OrderDelivery({
  order,
}: {
  order: HttpTypes.StoreOrder
}) {
  const address = order.shipping_address
  const method = order.shipping_methods?.[0]?.name
  const lines = [
    [address?.first_name, address?.last_name].filter(Boolean).join(" "),
    address?.address_1,
    address?.address_2,
    [address?.city, address?.province].filter(Boolean).join(", "),
    address?.phone,
  ].filter(Boolean)

  if (!method && !lines.length) {
    return null
  }

  return (
    <section className="text-sm" data-testid="order-delivery">
      <h2 className="text-base font-semibold">
        {isPickupOrder(order) ? "Pickup" : "Delivery"}
      </h2>
      {method && <p className="mt-2 font-medium">{method}</p>}
      <address className="mt-1 not-italic text-muted-foreground">
        {lines.map((line, index) => (
          <span key={index} className="block break-words">
            {line}
          </span>
        ))}
      </address>
    </section>
  )
}
