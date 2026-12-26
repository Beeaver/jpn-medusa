"use client"

import { useFormPending } from "@modules/common/components/action-form"
import { Button } from "@modules/common/components/ui"
import React from "react"

export function SubmitButton({
  children,
  variant = "primary",
  size = "medium",
  className,
  pendingText,
  "data-testid": dataTestId,
}: {
  children: React.ReactNode
  variant?: "primary" | "secondary" | "transparent" | null
  size?: "small" | "medium" | "large"
  className?: string
  pendingText?: string
  "data-testid"?: string
}) {
  const pending = useFormPending()

  return (
    <Button
      size={size}
      className={className}
      type="submit"
      isLoading={pending}
      pendingText={pendingText}
      variant={variant || "primary"}
      data-testid={dataTestId}
    >
      {children}
    </Button>
  )
}
