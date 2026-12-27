import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { Container, Heading, Text } from "@medusajs/ui"
import { JerseyPrint, PRINT_KEY } from "../../lib/jersey-options/print"
import { JerseyBack } from "../lib/team-orders"

/** The names and numbers to print for an order of single jerseys. */
const PrintsOnOrder = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const prints = (order.items ?? []).flatMap((item) => {
    const print = item.metadata?.[PRINT_KEY] as JerseyPrint | undefined
    return print ? [{ item, print }] : []
  })
  if (!prints.length) {
    return null
  }
  return (
    <Container className="divide-y p-0">
      <Heading level="h2" className="px-6 py-4">
        Names and numbers to print
      </Heading>
      {prints.map(({ item, print }) => (
        <div key={item.id} className="flex items-center gap-4 px-6 py-3">
          <div className="w-20 shrink-0">
            <JerseyBack {...print} />
          </div>
          <div className="min-w-0">
            <Text size="small" weight="plus">
              {`Name: ${print.name || "none"}`}
            </Text>
            <Text size="small" weight="plus">
              {`Number: ${print.number || "none"}`}
            </Text>
            <Text size="small" className="text-ui-fg-subtle">
              {`${item.product_title}, size ${item.variant_title}, quantity ${item.quantity}`}
            </Text>
          </div>
        </div>
      ))}
    </Container>
  )
}

export const config = defineWidgetConfig({ zone: "order.details.side.before" })

export default PrintsOnOrder
