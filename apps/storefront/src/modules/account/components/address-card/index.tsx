"use client"

import { OFFLINE_ERROR } from "@lib/constants"
import {
  deleteCustomerAddress,
  SaveState,
  setDefaultAddress,
} from "@lib/data/customer"
import { fullName, streetOf } from "@lib/util/customer"
import { HttpTypes } from "@medusajs/types"
import ErrorMessage from "@modules/checkout/components/error-message"
import { useState, useTransition } from "react"

const ACTION =
  "min-h-11 text-sm font-medium underline underline-offset-4 disabled:opacity-60"

export default function AddressCard({
  address,
  onEdit,
}: {
  address: HttpTypes.StoreCustomerAddress
  onEdit: () => void
}) {
  const [isRemoving, setIsRemoving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const name = fullName(address)

  const run = (action: (id: string) => Promise<SaveState>) =>
    startTransition(async () => {
      const result = await action(address.id).catch(() => ({
        error: OFFLINE_ERROR,
      }))
      startTransition(() => setError(result.error))
    })

  return (
    <li
      className={`flex flex-col border p-5 ${
        address.is_default_shipping ? "border-foreground" : "border-border"
      }`}
      data-testid="address-container"
    >
      {address.is_default_shipping && (
        <p className="mb-2 self-start bg-muted px-2 py-1 text-xs font-semibold">
          Used at checkout
        </p>
      )}
      <p className="break-words font-semibold">{name}</p>
      <address className="mb-3 mt-1 break-words text-sm not-italic text-muted-foreground">
        {[
          address.company,
          streetOf(address),
          [address.city, address.province].filter(Boolean).join(", "),
          address.phone,
        ]
          .filter(Boolean)
          .map((line, index) => (
            <span key={index} className="block">
              {line}
            </span>
          ))}
      </address>
      <ErrorMessage error={error} />
      <div className="mt-auto flex flex-wrap items-center gap-x-5">
        {isRemoving ? (
          <>
            <span className="text-sm">Remove this address?</span>
            <button
              type="button"
              autoFocus
              disabled={isPending}
              onClick={() => run(deleteCustomerAddress)}
              className={ACTION}
            >
              {isPending ? "Removing…" : "Yes, remove"}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => {
                setIsRemoving(false)
                setError(null)
              }}
              className={ACTION}
            >
              Keep it
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              aria-label={`Edit the address of ${name}, ${streetOf(address)}`}
              onClick={onEdit}
              className={ACTION}
            >
              Edit
            </button>
            {!address.is_default_shipping && (
              <button
                type="button"
                disabled={isPending}
                onClick={() => run(setDefaultAddress)}
                className={ACTION}
              >
                {isPending ? "Saving…" : "Use at checkout"}
              </button>
            )}
            <button
              type="button"
              aria-label={`Remove the address of ${name}, ${streetOf(address)}`}
              onClick={() => setIsRemoving(true)}
              className={ACTION}
            >
              Remove
            </button>
          </>
        )}
      </div>
    </li>
  )
}
