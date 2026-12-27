import { retrieveCustomer } from "@lib/data/customer"
import AddressBook from "@modules/account/components/address-book"
import PageHeading from "@modules/account/components/page-heading"
import { Metadata } from "next"
import { notFound } from "next/navigation"

export const metadata: Metadata = {
  title: "Addresses",
  description: "View your addresses",
}

export default async function Addresses(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params
  const customer = await retrieveCustomer()

  if (!customer) {
    notFound()
  }

  return (
    <div data-testid="addresses-page-wrapper">
      <PageHeading title="Addresses">
        Save the places we deliver to, and choose the one checkout starts with.
      </PageHeading>
      <AddressBook customer={customer} channel={countryCode} />
    </div>
  )
}
