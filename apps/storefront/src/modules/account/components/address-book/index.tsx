"use client"

import { sortAddresses } from "@lib/util/customer"
import { HttpTypes } from "@medusajs/types"
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@xsite/common/client"
import { Plus } from "lucide-react"
import { useState } from "react"
import AddressCard from "../address-card"
import AddressForm from "../address-form"
import { BUTTON } from "../form-button"

export default function AddressBook({
  customer,
}: {
  customer: HttpTypes.StoreCustomer
}) {
  // An address to change, or "new".
  const [editing, setEditing] = useState<
    HttpTypes.StoreCustomerAddress | "new"
  >()
  const addresses = sortAddresses(customer.addresses ?? [])
  const isNew = editing === "new"

  return (
    <>
      {addresses.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2">
          {addresses.map((address) => (
            <AddressCard
              key={address.id}
              address={address}
              onEdit={() => setEditing(address)}
            />
          ))}
        </ul>
      ) : (
        <p className="bg-muted p-6 text-sm">
          You have no saved address yet. Add one, and checkout is filled in for
          you.
        </p>
      )}
      <Button
        type="button"
        className={`mt-6 ${BUTTON}`}
        onClick={() => setEditing("new")}
        data-testid="add-address-button"
      >
        <Plus aria-hidden />
        Add an address
      </Button>

      <Dialog
        open={!!editing}
        onOpenChange={(isOpen) => !isOpen && setEditing(undefined)}
      >
        <DialogContent
          // The package's own bottom edge would halve the height, and its
          // close button is white on white (UI Builder request 45).
          className="bottom-auto max-h-[90dvh] overflow-y-auto rounded-none"
          showCloseButton={false}
        >
          <DialogHeader className="mb-5 text-left">
            <DialogTitle>
              {isNew ? "Add an address" : "Edit address"}
            </DialogTitle>
            <DialogDescription>
              Where we deliver, and who we call on the way.
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <AddressForm
              address={isNew ? undefined : editing}
              customer={customer}
              onClose={() => setEditing(undefined)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
