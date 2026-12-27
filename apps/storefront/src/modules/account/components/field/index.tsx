"use client"

import { ValidatedField } from "@xsite/common/client"
import { ReactElement } from "react"

export const FIELD =
  "h-12 w-full border border-input bg-background px-3 text-base outline-none focus-visible:border-foreground"

/** A label above an input or select, with its error below. */
export default function Field({
  label,
  isOptional,
  className = "",
  children,
}: {
  label: string
  isOptional?: boolean
  className?: string
  children: ReactElement<{ className?: string }>
}) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1 block text-sm font-medium">
        {label}
        {isOptional && (
          <span className="font-normal text-muted-foreground"> (optional)</span>
        )}
      </span>
      <ValidatedField label={label}>{children}</ValidatedField>
    </label>
  )
}
