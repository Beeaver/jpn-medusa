"use client"

import { useState } from "react"
import Field, { FIELD } from "../field"

/** A password that can be shown while typing. */
export default function PasswordField({
  autoComplete,
}: {
  autoComplete: "current-password" | "new-password"
}) {
  const [isShown, setIsShown] = useState(false)

  return (
    <div className="relative">
      <Field label="Password">
        <input
          name="password"
          type={isShown ? "text" : "password"}
          required
          autoComplete={autoComplete}
          className={FIELD}
          data-testid="password-input"
        />
      </Field>
      <button
        type="button"
        onClick={() => setIsShown(!isShown)}
        aria-label={isShown ? "Hide password" : "Show password"}
        className="absolute right-0 top-0 text-sm underline underline-offset-4"
      >
        {isShown ? "Hide" : "Show"}
      </button>
    </div>
  )
}
