import { retrieveCustomer } from "@lib/data/customer"
import PageHeading from "@modules/account/components/page-heading"
import ProfileForm from "@modules/account/components/profile-form"
import SignOut from "@modules/account/components/sign-out"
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
      <SignOut className="mt-6 small:hidden" />
    </div>
  )
}
