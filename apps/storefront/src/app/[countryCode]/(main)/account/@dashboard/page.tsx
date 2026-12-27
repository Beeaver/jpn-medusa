import { retrieveCustomer } from "@lib/data/customer"
import { listOrders } from "@lib/data/orders"
import Overview from "@modules/account/components/overview"
import { Metadata } from "next"
import { notFound } from "next/navigation"

export const metadata: Metadata = {
  title: "Account",
  description: "Overview of your account activity.",
}

const LATEST = 3

export default async function OverviewTemplate(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params
  const [customer, latest] = await Promise.all([
    retrieveCustomer(),
    listOrders(LATEST).catch(() => null),
  ])

  if (!customer) {
    notFound()
  }

  return (
    <Overview
      customer={customer}
      orders={latest?.orders ?? null}
      orderCount={latest?.count ?? 0}
      channel={countryCode}
    />
  )
}
