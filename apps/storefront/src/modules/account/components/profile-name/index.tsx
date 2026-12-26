"use client"

import React, { useEffect } from "react"

import { useActionForm } from "@lib/hooks/use-action-form"
import ActionForm from "@modules/common/components/action-form"
import Input from "@modules/common/components/input"

import AccountInfo from "../account-info"
import { HttpTypes } from "@medusajs/types"
import { updateCustomer } from "@lib/data/customer"

type MyInformationProps = {
  customer: HttpTypes.StoreCustomer
}

const ProfileName: React.FC<MyInformationProps> = ({ customer }) => {
  const [successState, setSuccessState] = React.useState(false)

  const updateCustomerName = async (
    _currentState: { success: boolean; error: string | null },
    formData: FormData
  ) => {
    const customer = {
      first_name: formData.get("first_name") as string,
      last_name: formData.get("last_name") as string,
    }

    try {
      await updateCustomer(customer)
      return { success: true, error: null }
    } catch (error) {
      return { success: false, error: String(error) }
    }
  }

  const { state, offlineError, form } = useActionForm(updateCustomerName, {
    error: null as string | null,
    success: false,
  })

  const error = offlineError ?? state.error ?? undefined

  const clearState = () => {
    setSuccessState(false)
  }

  useEffect(() => {
    setSuccessState(state.success)
  }, [state])

  return (
    <ActionForm form={form} className="w-full overflow-visible">
      <AccountInfo
        label="Name"
        currentInfo={[customer.first_name, customer.last_name]
          .filter(Boolean)
          .join(" ")}
        isSuccess={successState}
        isError={!!error}
        errorMessage={error}
        clearState={clearState}
        data-testid="account-name-editor"
      >
        <div className="grid grid-cols-2 gap-x-4">
          <Input
            label="First name"
            name="first_name"
            required
            defaultValue={customer.first_name ?? ""}
            data-testid="first-name-input"
          />
          <Input
            label="Last name"
            name="last_name"
            required
            defaultValue={customer.last_name ?? ""}
            data-testid="last-name-input"
          />
        </div>
      </AccountInfo>
    </ActionForm>
  )
}

export default ProfileName
