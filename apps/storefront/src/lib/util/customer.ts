import { HttpTypes } from "@medusajs/types"

type Named = { first_name?: string | null; last_name?: string | null }

export const fullName = ({ first_name, last_name }: Named) =>
  [first_name, last_name].filter(Boolean).join(" ")

/** Both lines of the street. Only imported addresses have a second one. */
export const streetOf = (address: HttpTypes.StoreCustomerAddress) =>
  [address.address_1, address.address_2].filter(Boolean).join(", ")

/** The one checkout starts with first, then the newest. */
export const sortAddresses = (addresses: HttpTypes.StoreCustomerAddress[]) =>
  [...addresses].sort(
    (a, b) =>
      Number(b.is_default_shipping) - Number(a.is_default_shipping) ||
      String(b.created_at).localeCompare(String(a.created_at))
  )
