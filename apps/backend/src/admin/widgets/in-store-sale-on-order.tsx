import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { Container, Heading, Text } from "@medusajs/ui"
import { SALE_KEY } from "../../lib/in-store-sales/shared"

/** Tells an in-store sale from a website order. */
const InStoreSaleOnOrder = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const shop = order.metadata?.[SALE_KEY]
  if (typeof shop !== "string") {
    return null
  }
  return (
    <Container className="px-6 py-4">
      <Heading level="h2">In-store sale</Heading>
      <Text size="small" className="text-ui-fg-subtle">
        {`Sold in the shop at ${shop}. To undo it, open In-store sale > Sales of the day.`}
      </Text>
    </Container>
  )
}

export const config = defineWidgetConfig({ zone: "order.details.side.before" })

export default InStoreSaleOnOrder
