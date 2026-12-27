"use client"

import {
  deleteCustomerAddress,
  saveAddress,
  setDefaultAddress,
} from "@lib/data/customer"
import { fullName, sortAddresses, streetOf } from "@lib/util/customer"
import { getDistricts } from "@lib/util/districts"
import { useAccountAction } from "@lib/hooks/use-account-action"
import { HttpTypes } from "@medusajs/types"
import { AccountAddressBook } from "@xsite/ui-account1"

/** The same fields as checkout. */
export default function AddressBook({
  customer,
  channel,
}: {
  customer: HttpTypes.StoreCustomer
  channel: string
}) {
  const addresses = sortAddresses(customer.addresses ?? [])
  const districts = getDistricts(channel)
  const [first] = addresses
  const run = useAccountAction()

  return (
    <>
      {addresses.length > 1 && (
        <p className="mb-4 break-words text-sm" data-testid="checkout-address">
          Checkout starts with:{" "}
          <strong>
            {[fullName(first), streetOf(first), first.city]
              .filter(Boolean)
              .join(", ")}
          </strong>
        </p>
      )}
      <AccountAddressBook
        addresses={addresses.map((address) => ({
          id: address.id,
          name: fullName(address),
          phone: address.phone ?? "",
          address: streetOf(address),
          city: address.city ?? "",
          district: address.province ?? "",
        }))}
        addressFields={["name", "phone", "address", "city", "district"]}
        requiredFields={[
          "name",
          "phone",
          "address",
          "city",
          ...(districts ? (["district"] as const) : []),
        ]}
        districtOptions={districts}
        onAdd={(values) => run(() => saveAddress(values, { channel }))}
        onEdit={(id, values) => run(() => saveAddress(values, { channel, id }))}
        onRemove={(id) => run(() => deleteCustomerAddress(id))}
        // Checkout uses the only address there is anyway.
        onUseAtCheckout={
          addresses.length > 1
            ? (id) => run(() => setDefaultAddress(id))
            : undefined
        }
        labels={{
          add: "Add an address",
          save: "Save address",
          empty:
            "You have no saved address yet. Add one, and checkout is filled in for you.",
          used: "Checkout now starts with this address.",
        }}
      />
    </>
  )
}
