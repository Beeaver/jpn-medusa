"use client"

import { saveProfile } from "@lib/data/customer"
import { useActionForm } from "@lib/hooks/use-action-form"
import { fullName } from "@lib/util/customer"
import { HttpTypes } from "@medusajs/types"
import ErrorMessage from "@modules/checkout/components/error-message"
import ActionForm from "@modules/common/components/action-form"
import { useState } from "react"
import Field, { FIELD } from "../field"
import FormButton from "../form-button"

export default function ProfileForm({
  customer,
}: {
  customer: HttpTypes.StoreCustomer
}) {
  const { state, offlineError, form } = useActionForm(saveProfile, {
    success: false,
    error: null,
  })
  // The result that the customer has typed past, which no longer says "Saved".
  const [seen, setSeen] = useState(state)
  const isSaved = state.success && state !== seen && !form.isPending

  return (
    <ActionForm
      form={form}
      onChange={() => setSeen(state)}
      className="flex max-w-md flex-col gap-5"
    >
      <Field label="Full name">
        <input
          name="name"
          required
          autoComplete="name"
          defaultValue={fullName(customer)}
          className={FIELD}
          data-testid="name-input"
        />
      </Field>
      <Field label="Phone">
        <input
          name="phone"
          type="tel"
          required
          autoComplete="tel"
          defaultValue={customer.phone ?? ""}
          className={FIELD}
          data-testid="phone-input"
        />
      </Field>
      <div>
        <p className="text-sm font-medium">Email</p>
        {/* Read-only: the store can't change a customer's email yet. */}
        <p className="mt-1 break-words" data-testid="current-email">
          {customer.email}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          You sign in with this address. Contact us if it needs to change.
        </p>
      </div>
      <ErrorMessage error={offlineError ?? state.error} />
      <div className="flex flex-wrap items-center gap-4">
        <FormButton>Save changes</FormButton>
        <p role="status" className="text-sm font-medium">
          {isSaved && "Saved"}
        </p>
      </div>
    </ActionForm>
  )
}
