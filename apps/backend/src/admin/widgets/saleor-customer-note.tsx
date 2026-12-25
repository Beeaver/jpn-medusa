import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminCustomer, DetailWidgetProps } from "@medusajs/framework/types"
import { Container, Heading } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import type { CustomerArchive } from "../../lib/saleor-archive/read"
import { dateTime, Rows } from "../lib/saleor-history"
import { adminFetch } from "../lib/staff-access"

/** What Saleor knew about an imported customer and Medusa has no place for. */
const SaleorCustomerNote = ({ data: customer }: DetailWidgetProps<AdminCustomer>) => {
  const { data } = useQuery({
    queryKey: ["saleor-history", customer.id],
    queryFn: () =>
      adminFetch<{ history: CustomerArchive | null }>(`customers/${customer.id}/saleor-history`),
    enabled: !!customer.metadata?.saleor_id,
  })
  if (!data?.history) {
    return null
  }
  const { note, joined_at, last_login } = data.history
  return (
    <Container className="divide-y p-0">
      <Heading level="h2" className="px-6 py-4">
        Saleor history
      </Heading>
      <Rows
        title="Customer"
        rows={[
          ["Joined", dateTime(joined_at)],
          ["Last sign-in", dateTime(last_login)],
          ["Staff note", note],
        ]}
      />
    </Container>
  )
}

export const config = defineWidgetConfig({ zone: "customer.details.after" })

export default SaleorCustomerNote
