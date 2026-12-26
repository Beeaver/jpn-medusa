"use client"

import React, { useEffect } from "react"

import { useActionForm } from "@lib/hooks/use-action-form"
import ActionForm from "@modules/common/components/action-form"
import Input from "@modules/common/components/input"

import AccountInfo from "../account-info"
import { HttpTypes } from "@medusajs/types"
// import { updateCustomer } from "@lib/data/customer"

type MyInformationProps = {
  customer: HttpTypes.StoreCustomer
}

const ProfileEmail: React.FC<MyInformationProps> = ({ customer }) => {
  const [successState, setSuccessState] = React.useState(false)

  // TODO: It seems we don't support updating emails now?
  const updateCustomerEmail = async (
    _currentState: { success: boolean; error: string | null },
    _formData: FormData
  ) => {
    try {
      // email: formData.get("email") as string
      return { success: true, error: null }
    } catch (error) {
      return { success: false, error: String(error) }
    }
  }

  const { state, offlineError, form } = useActionForm(updateCustomerEmail, {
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
    <ActionForm form={form} className="w-full">
      <AccountInfo
        label="Email"
        currentInfo={`${customer.email}`}
        isSuccess={successState}
        isError={!!error}
        errorMessage={error}
        clearState={clearState}
        data-testid="account-email-editor"
      >
        <div className="grid grid-cols-1 gap-y-2">
          <Input
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={customer.email}
            data-testid="email-input"
          />
        </div>
      </AccountInfo>
    </ActionForm>
  )
}

export default ProfileEmail
