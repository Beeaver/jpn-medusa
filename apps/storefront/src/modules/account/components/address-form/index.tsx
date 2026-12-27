"use client"

import { saveAddress } from "@lib/data/customer"
import { useActionForm } from "@lib/hooks/use-action-form"
import { fullName, streetOf } from "@lib/util/customer"
import { getDistricts } from "@lib/util/districts"
import { HttpTypes } from "@medusajs/types"
import ErrorMessage from "@modules/checkout/components/error-message"
import ActionForm from "@modules/common/components/action-form"
import { Button } from "@xsite/common/client"
import { useParams } from "next/navigation"
import { useEffect } from "react"
import Field, { FIELD } from "../field"
import FormButton, { BUTTON } from "../form-button"

type AddressFormProps = {
  /** The address to change. Without it, a new one is added. */
  address?: HttpTypes.StoreCustomerAddress
  customer: HttpTypes.StoreCustomer
  onClose: () => void
}

/** The same fields as checkout. */
export default function AddressForm({
  address,
  customer,
  onClose,
}: AddressFormProps) {
  const channel = useParams().countryCode as string
  const { state, offlineError, form } = useActionForm(saveAddress, {
    success: false,
    error: null,
  })

  useEffect(() => {
    if (state.success) onClose()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  const districts = getDistricts(channel)
  const district = address?.province ?? ""
  // Checkout uses the only address there is anyway.
  const isDefault = address?.is_default_shipping || !customer.addresses?.length

  return (
    <ActionForm form={form} className="flex flex-col gap-4">
      <Field label="Full name">
        <input
          name="name"
          required
          autoComplete="name"
          defaultValue={fullName(address ?? customer)}
          className={FIELD}
        />
      </Field>
      <Field label="Phone">
        <input
          name="phone"
          type="tel"
          required
          autoComplete="tel"
          defaultValue={(address ?? customer).phone ?? ""}
          className={FIELD}
        />
      </Field>
      <Field label="Street address">
        <input
          name="address"
          required
          autoComplete="street-address"
          defaultValue={address ? streetOf(address) : ""}
          className={FIELD}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="City">
          <input
            name="city"
            required
            autoComplete="address-level2"
            defaultValue={address?.city ?? ""}
            className={FIELD}
          />
        </Field>
        <Field label="District">
          {districts ? (
            <select
              name="district"
              required
              autoComplete="address-level1"
              // Imported addresses can have a province here instead.
              defaultValue={districts.includes(district) ? district : ""}
              className={FIELD}
            >
              <option value="" disabled>
                Choose a district
              </option>
              {districts.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          ) : (
            <input
              name="district"
              autoComplete="address-level1"
              defaultValue={district}
              className={FIELD}
            />
          )}
        </Field>
      </div>
      {!isDefault && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="is_default"
            className="size-5 accent-primary"
          />
          Use this address at checkout
        </label>
      )}
      <ErrorMessage error={offlineError ?? state.error} />
      <div className="flex flex-wrap gap-3">
        <FormButton>Save address</FormButton>
        <Button
          type="button"
          variant="outline"
          className={BUTTON}
          onClick={onClose}
        >
          Cancel
        </Button>
      </div>
      {/* Last, as the global styles move any label that follows an input. */}
      <input type="hidden" name="channel" value={channel} />
      {address && <input type="hidden" name="id" value={address.id} />}
      {isDefault && <input type="hidden" name="is_default" value="on" />}
    </ActionForm>
  )
}
