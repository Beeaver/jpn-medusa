import { retrieveCustomer } from "@lib/data/customer"
import PageHeading from "@modules/account/components/page-heading"
import ProfileForm from "@modules/account/components/profile-form"
import { Metadata } from "next"
import { notFound } from "next/navigation"

export const metadata: Metadata = {
  title: "Profile",
  description: "View and edit your Jersey Pasal Nepal profile.",
}

export default async function Profile() {
  const customer = await retrieveCustomer()

  if (!customer) {
    notFound()
  }

  return (
    <div data-testid="profile-page-wrapper">
      <PageHeading title="Profile">
        Your name, and the number we call about your orders.
      </PageHeading>
      <ProfileForm customer={customer} />
      <p className="mt-4 max-w-xl text-sm text-muted-foreground">
        You sign in with your email. Contact us if it needs to change.
      </p>
    </div>
  )
}
