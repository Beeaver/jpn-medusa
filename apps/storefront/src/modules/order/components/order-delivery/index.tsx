import { HttpTypes } from "@medusajs/types"

/** Where the order goes, or who collects it. */
export default function OrderDelivery({
  order,
}: {
  order: HttpTypes.StoreOrder
}) {
  const address = order.shipping_address
  const method = order.shipping_methods?.[0]?.name

  return (
    <div className="text-sm" data-testid="order-delivery">
      {method && <p className="font-medium">{method}</p>}
      <address className="not-italic text-muted-foreground">
        {[
          [address?.first_name, address?.last_name].filter(Boolean).join(" "),
          address?.address_1,
          address?.address_2,
          [address?.city, address?.province].filter(Boolean).join(", "),
          address?.phone,
        ]
          .filter(Boolean)
          .map((line, index) => (
            <span key={index} className="block">
              {line}
            </span>
          ))}
      </address>
    </div>
  )
}
