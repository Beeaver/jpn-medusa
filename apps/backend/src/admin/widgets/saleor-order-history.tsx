import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { Container, Heading, Text } from "@medusajs/ui"

type Metadata = Record<string, unknown> | null | undefined

const text = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : ""

const words = (value: unknown) => {
  const plain = text(value).replace(/[-_]+/g, " ")
  return plain && plain[0].toUpperCase() + plain.slice(1)
}

const details = (value: unknown): [string, string][] =>
  value && typeof value === "object"
    ? Object.entries(value).map(([key, v]) => [words(key), text(v)])
    : []

const Rows = ({ title, rows }: { title: string; rows: [string, string][] }) => (
  <div className="flex flex-col gap-y-2 px-6 py-4">
    <Text size="small" leading="compact" weight="plus">
      {title}
    </Text>
    <dl className="grid grid-cols-[2fr_3fr] gap-x-4 gap-y-1">
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="txt-compact-small text-ui-fg-subtle">{label}</dt>
            <dd className="txt-compact-small min-w-0 break-words">{value}</dd>
          </div>
        ))}
    </dl>
  </div>
)

/** What Saleor knew about an imported order and Medusa has no place for. */
const SaleorOrderHistory = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const metadata = order.metadata as Metadata
  if (!metadata?.saleor_id) {
    return null
  }
  const payments = (order.payment_collections ?? [])
    .flatMap((collection) => collection.payments ?? [])
    .map((payment) => (payment as { metadata?: Metadata }).metadata)
    .filter((m) => m?.saleor_id)
  const fulfillments = (order.fulfillments ?? [])
    .map((fulfillment) => fulfillment.metadata as Metadata)
    .filter((m) => m?.saleor_id)

  return (
    <Container className="divide-y p-0">
      <Heading level="h2" className="px-6 py-4">
        Saleor history
      </Heading>
      <Rows
        title="Order"
        rows={[
          ["Number", text(metadata.saleor_number)],
          ["Status", words(metadata.saleor_status)],
          ["Payment status", words(metadata.saleor_payment_status)],
          ["Customer note", text(metadata.customer_note)],
          ...details(metadata.saleor_details),
        ]}
      />
      {payments.map((payment) => (
        <Rows
          key={text(payment!.saleor_id)}
          title="Payment"
          rows={[
            ["Method", text(payment!.saleor_method)],
            ["Reference", text(payment!.saleor_reference)],
            ["Status", words(payment!.saleor_status)],
            ...details(payment!.saleor_details),
          ]}
        />
      ))}
      {fulfillments.map((fulfillment) => (
        <Rows
          key={text(fulfillment!.saleor_id)}
          title={`Fulfillment ${text(fulfillment!.saleor_number)}`}
          rows={[["Status", words(fulfillment!.saleor_status)]]}
        />
      ))}
    </Container>
  )
}

export const config = defineWidgetConfig({ zone: "order.details.side.after" })

export default SaleorOrderHistory
