import { listOrders } from "@lib/data/orders"
import OrderOverview from "@modules/account/components/order-overview"
import PageHeading from "@modules/account/components/page-heading"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { Metadata } from "next"

export const metadata: Metadata = {
  title: "Orders",
  description: "Overview of your previous orders.",
}

const PAGE_SIZE = 10
const MAX_ORDERS = 500

export default async function Orders(props: {
  searchParams: Promise<{ show?: string }>
}) {
  const { show } = await props.searchParams
  // In the address, so that Back from an order returns to the same list.
  const shown = Math.min(
    Math.max(Math.floor(Number(show)) || 0, PAGE_SIZE),
    MAX_ORDERS
  )
  const { orders, count } = await listOrders(shown)

  return (
    <div data-testid="orders-page-wrapper">
      <PageHeading title="Orders">
        Open an order to see its progress, items and payment.
      </PageHeading>
      <OrderOverview orders={orders} />
      {count > orders.length && shown < MAX_ORDERS && (
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <LocalizedClientLink
            href={`/account/orders?show=${shown + PAGE_SIZE}`}
            scroll={false}
            className="inline-flex min-h-12 items-center border border-border px-6 text-sm font-semibold hover:bg-muted"
          >
            Show more orders
          </LocalizedClientLink>
          <p className="text-sm text-muted-foreground">
            {orders.length} of {count}
          </p>
        </div>
      )}
      <p className="mt-8 text-sm text-muted-foreground">
        Is an order missing? It may be under another email address.{" "}
        <LocalizedClientLink
          href="/contact"
          className="underline underline-offset-4"
        >
          Contact us
        </LocalizedClientLink>{" "}
        and we&apos;ll look it up.
      </p>
    </div>
  )
}
