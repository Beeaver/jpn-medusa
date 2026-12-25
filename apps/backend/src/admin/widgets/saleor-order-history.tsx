import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { Container, Heading, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import type { OrderArchive, PaymentAttempt, TimelineEntry } from "../../lib/saleor-archive/read"
import { dateTime, Rows, text, words } from "../lib/saleor-history"
import { adminFetch } from "../lib/staff-access"

type Metadata = Record<string, unknown> | null | undefined

const details = (value: unknown): [string, string][] =>
  value && typeof value === "object"
    ? Object.entries(value).map(([key, v]) => [words(key), text(v)])
    : []

const Timeline = ({ entries }: { entries: TimelineEntry[] }) => (
  <details className="px-6 py-4">
    <summary className="cursor-pointer">
      <Text as="span" size="small" leading="compact" weight="plus">
        Timeline ({entries.length})
      </Text>
    </summary>
    <ol className="mt-3 flex max-h-96 flex-col gap-y-3 overflow-y-auto">
      {entries.map((entry, index) => (
        <li key={index}>
          <Text size="small" leading="compact">
            {words(entry.type)}
          </Text>
          {entry.text && (
            <Text size="small" className="whitespace-pre-line break-words">
              {entry.text}
            </Text>
          )}
          <Text size="xsmall" className="text-ui-fg-subtle">
            {[dateTime(entry.at), entry.by].filter(Boolean).join(" · ")}
          </Text>
        </li>
      ))}
    </ol>
  </details>
)

const attemptRows = (payment: PaymentAttempt): [string, string][] => [
  ["Gateway", payment.gateway],
  ["Status", words(payment.status)],
  ["Amount", String(payment.amount)],
  ["Reference", payment.reference],
  ["Date", dateTime(payment.at)],
  ...payment.steps.map((step): [string, string] => [
    words(step.kind),
    [String(step.amount), !step.ok && "failed", dateTime(step.at), step.message]
      .filter(Boolean)
      .join(" · "),
  ]),
]

/** What Saleor knew about an imported order and Medusa has no place for. */
const SaleorOrderHistory = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const metadata = order.metadata as Metadata
  const { data } = useQuery({
    queryKey: ["saleor-history", order.id],
    queryFn: () =>
      adminFetch<{ history: OrderArchive | null }>(`orders/${order.id}/saleor-history`),
    enabled: !!metadata?.saleor_id,
  })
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
  const archive = data?.history
  // Attempts that took no money are not payments in Medusa.
  const shown = new Set(payments.map((m) => text(m!.saleor_id)))
  const attempts = (archive?.payments ?? []).filter((p) => !shown.has(p.id))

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
          ["Payment method", text(metadata.saleor_payment_method)],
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
      {attempts.map((payment) => (
        <Rows key={payment.id} title="Payment attempt" rows={attemptRows(payment)} />
      ))}
      {!!archive?.discounts.length && (
        <Rows
          title="Discounts"
          rows={archive.discounts.map((d) => [
            words(d.name) || "Discount",
            [String(d.amount), d.reason].filter(Boolean).join(" · "),
          ])}
        />
      )}
      {!!archive?.invoices.length && (
        <Rows
          title="Invoices"
          rows={archive.invoices.map((i) => [i.number || "Invoice", dateTime(i.at) || "Created"])}
        />
      )}
      {!!archive?.timeline.length && <Timeline entries={archive.timeline} />}
    </Container>
  )
}

export const config = defineWidgetConfig({ zone: "order.details.side.after" })

export default SaleorOrderHistory
