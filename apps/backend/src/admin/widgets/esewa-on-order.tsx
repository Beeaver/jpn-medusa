import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { Container, Heading, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router-dom"
import type { EsewaPayment } from "../../lib/esewa/rules"
import { formatNpr, PaymentBadge, PaymentProblem } from "../lib/esewa"
import { adminFetch, useMyAccess } from "../lib/staff-access"

/** What the customer paid on eSewa for this order, and refunds to make. */
const EsewaOnOrder = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const access = useMyAccess()
  const { data } = useQuery({
    // A refund changes the order, and this with it.
    queryKey: ["esewa", "order", order.id, order.payment_status, order.updated_at],
    queryFn: () =>
      adminFetch<{ payments: EsewaPayment[] }>(`orders/${order.id}/esewa`),
  })
  if (!data?.payments.length) {
    return null
  }
  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">eSewa</Heading>
        {access.data?.full_access && (
          <Link
            to="/esewa-payments"
            className="text-ui-fg-interactive txt-small"
          >
            All payments
          </Link>
        )}
      </div>
      {data.payments.map((payment) => (
        <div key={payment.id} className="flex flex-col gap-2 px-6 py-3">
          <div className="flex items-center justify-between gap-3">
            <Text size="small" weight="plus">
              {formatNpr(payment.total_amount)}
            </Text>
            <PaymentBadge {...payment} />
          </div>
          <Text size="small" className="text-ui-fg-subtle">
            {`eSewa code ${payment.ref_id}`}
          </Text>
          <PaymentProblem payment={payment} />
        </div>
      ))}
    </Container>
  )
}

export const config = defineWidgetConfig({ zone: "order.details.side.before" })

export default EsewaOnOrder
