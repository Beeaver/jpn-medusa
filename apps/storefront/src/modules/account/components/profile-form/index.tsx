"use client"

import { saveProfile } from "@lib/data/customer"
import { fullName } from "@lib/util/customer"
import { useAccountAction } from "@lib/hooks/use-account-action"
import { HttpTypes } from "@medusajs/types"
import { AccountProfileForm } from "@xsite/ui-account1"

export default function ProfileForm({
  customer,
}: {
  customer: HttpTypes.StoreCustomer
}) {
  const run = useAccountAction()

  return (
    <AccountProfileForm
      profile={{
        name: fullName(customer),
        phone: customer.phone ?? "",
        email: customer.email,
      }}
      onSave={(values) => run(() => saveProfile(values))}
    />
  )
}
