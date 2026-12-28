import { localizedPath } from "@lib/util/localized-path"
import { toOrderSummary } from "@lib/util/order"
import { getChannelLocale } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { AccountOrderList } from "@xsite/ui-account1"
import OrderLink from "../order-link"

type OrderOverviewProps = {
  orders: HttpTypes.StoreOrder[]
  channel: string
  /** Where more orders are shown, and how many there are. */
  more?: { path: string; count: number }
}

export default function OrderOverview({
  orders,
  channel,
  more,
}: OrderOverviewProps) {
  return (
    <AccountOrderList
      orders={orders.map((order) => toOrderSummary(order, channel))}
      currency="NPR"
      locale={getChannelLocale(channel)}
      linkComponent={OrderLink}
      moreHref={more && localizedPath(channel, more.path)}
      moreCount={more?.count}
      // Keeps the place in the list. Next.js ignores `scroll` when it reuses the
      // prefetched list without `?show=`, so this address gets its own prefetch.
      moreLinkProps={{ scroll: false, prefetch: true }}
      labels={{ more: "Show more orders" }}
      emptyState={
        <div data-testid="no-orders-container">
          <p className="font-medium">You have no orders yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            When you order, you can follow it here.
          </p>
          <LocalizedClientLink
            href="/products"
            className="mt-4 inline-flex min-h-12 items-center bg-primary px-6 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Browse jerseys
          </LocalizedClientLink>
        </div>
      }
    />
  )
}
