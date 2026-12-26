"use client"

import type { ActionFormHandle } from "@lib/hooks/use-action-form"
import { ValidatedForm } from "@xsite/common/client"
import { ComponentProps, createContext, useContext } from "react"

const PendingContext = createContext(false)

/** Whether the form around this component is being sent. */
export const useFormPending = () => useContext(PendingContext)

/**
 * The xsite form with inline checks, for a server action. Use it with
 * `useActionForm`, and put `Input`, `NativeSelect` and `SubmitButton` inside.
 */
export default function ActionForm({
  form,
  ...props
}: { form: ActionFormHandle } & Omit<
  ComponentProps<typeof ValidatedForm>,
  "action" | "onSubmit"
>) {
  return (
    <PendingContext.Provider value={form.isPending}>
      <ValidatedForm
        {...props}
        aria-busy={form.isPending}
        // Covers a submit before the page is interactive.
        action={form.submit}
        // React empties a form after its action. Sending it from here keeps
        // what the customer typed, for when the request fails.
        onSubmit={(event) => {
          event.preventDefault()
          form.submit(new FormData(event.currentTarget))
        }}
      />
    </PendingContext.Provider>
  )
}
