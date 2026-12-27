import { fullName, sortAddresses, streetOf } from "@lib/util/customer"
import { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { ReactNode } from "react"
import OrderOverview from "../order-overview"
import SignOut from "../sign-out"

const LINK = "text-sm font-medium underline underline-offset-4"

const Card = ({
  title,
  href,
  action,
  children,
}: {
  title: string
  href: string
  action: string
  children: ReactNode
}) => (
  <section className="flex flex-col items-start border border-border p-5">
    <h2 className="font-semibold">{title}</h2>
    <div className="mb-4 mt-2 max-w-full break-words text-sm text-muted-foreground">
      {children}
    </div>
    <LocalizedClientLink href={href} className={`mt-auto py-1 ${LINK}`}>
      {action}
    </LocalizedClientLink>
  </section>
)

type OverviewProps = {
  customer: HttpTypes.StoreCustomer
  /** The latest few, or null when they couldn't be loaded. */
  orders: HttpTypes.StoreOrder[] | null
  orderCount: number
}

export default function Overview({
  customer,
  orders,
  orderCount,
}: OverviewProps) {
  const name = fullName(customer)
  const [address] = sortAddresses(customer.addresses ?? [])

  return (
    <div data-testid="overview-page-wrapper">
      <h1
        className="break-words text-2xl font-semibold sm:text-3xl"
        data-testid="welcome-message"
      >
        {customer.first_name ? `Hello, ${customer.first_name}` : "Your account"}
      </h1>
      <p className="mt-1 break-words text-muted-foreground">
        Signed in as <span data-testid="customer-email">{customer.email}</span>
      </p>

      <section className="mt-8">
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2 className="font-semibold">Latest orders</h2>
          {!!orders && orderCount > orders.length && (
            <LocalizedClientLink href="/account/orders" className={LINK}>
              See all {orderCount}
            </LocalizedClientLink>
          )}
        </div>
        {orders ? (
          <OrderOverview orders={orders} />
        ) : (
          <p className="bg-muted p-6 text-sm">
            We couldn&apos;t load your orders. Please reload the page.
          </p>
        )}
      </section>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <Card
          title="Delivery address"
          href="/account/addresses"
          action={address ? "Manage addresses" : "Add an address"}
        >
          {address ? (
            <address className="not-italic">
              {[
                fullName(address),
                streetOf(address),
                [address.city, address.province].filter(Boolean).join(", "),
              ]
                .filter(Boolean)
                .map((line, index) => (
                  <span key={index} className="block">
                    {line}
                  </span>
                ))}
            </address>
          ) : (
            "Save one, and checkout is filled in for you."
          )}
        </Card>
        <Card
          title="Your details"
          href="/account/profile"
          action={name && customer.phone ? "Edit details" : "Add your details"}
        >
          <p>{name || "No name yet"}</p>
          <p>{customer.phone || "No phone number yet"}</p>
        </Card>
      </div>

      <SignOut className="mt-6 small:hidden" />
    </div>
  )
}
