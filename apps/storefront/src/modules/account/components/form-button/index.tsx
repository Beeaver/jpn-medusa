"use client"

import { useFormPending } from "@modules/common/components/action-form"
import { Button, LoadingSpinner } from "@xsite/common/client"

export const BUTTON = "h-12 rounded-none px-6 font-semibold"

/** Submits the form around it. */
export default function FormButton({
  children,
  pendingText = "Saving…",
  className = "",
  "data-testid": testId = "save-button",
}: {
  children: string
  pendingText?: string
  className?: string
  "data-testid"?: string
}) {
  const isPending = useFormPending()

  return (
    <Button
      type="submit"
      disabled={isPending}
      className={`${BUTTON} ${className}`}
      data-testid={testId}
    >
      {isPending ? (
        <span>
          <LoadingSpinner />
          {pendingText}
        </span>
      ) : (
        children
      )}
    </Button>
  )
}
