"use client"

import { OFFLINE_ERROR } from "@lib/constants"
import { sendSignInCode, signInWithCode } from "@lib/data/sign-in"
import {
  LoadingSpinner,
  ValidatedField,
  ValidatedForm,
} from "@xsite/common/client"
import { useParams } from "next/navigation"
import { FormEvent, useEffect, useRef, useState } from "react"

const CODE_LENGTH = 6

const FIELD =
  "h-12 w-full border border-input bg-background px-3 focus-visible:outline-primary"
const BUTTON =
  "min-h-12 w-full bg-primary px-4 font-semibold uppercase text-primary-foreground disabled:opacity-60"
const LINK =
  "underline underline-offset-4 disabled:no-underline disabled:opacity-60"

/** Signs in, or creates an account, with a code sent by email. */
export default function EmailSignIn({ next }: { next?: string }) {
  const channel = useParams().countryCode as string
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [isSent, setIsSent] = useState(false)
  const [resendIn, setResendIn] = useState(0)
  const [pending, setPending] = useState<"send" | "verify">()
  const [error, setError] = useState<string>()
  const lock = useRef(false)

  useEffect(() => {
    if (resendIn <= 0) return
    const timer = setTimeout(() => setResendIn(resendIn - 1), 1000)
    return () => clearTimeout(timer)
  }, [resendIn])

  // One request at a time. Resolves to whether it worked.
  const run = async <T extends { error?: string }>(
    kind: "send" | "verify",
    action: () => Promise<T>
  ): Promise<T | undefined> => {
    if (lock.current) return
    lock.current = true
    setPending(kind)

    const result = await action().catch(() => ({ error: OFFLINE_ERROR } as T))
    lock.current = false
    if (result.error) {
      setPending(undefined)
      setError(result.error)
      return
    }
    // Not sooner: the buttons would move up under a second tap.
    setError(undefined)
    return result
  }

  const send = async () => {
    const result = await run("send", () =>
      sendSignInCode({ email, channel, next })
    )
    if (!result) return
    setPending(undefined)
    setCode("")
    setIsSent(true)
    setResendIn(result.resendIn ?? 0)
  }

  const verify = async (value: string) => {
    const result = await run("verify", () => signInWithCode(value, channel))
    // Stays pending: the next page is on its way.
    if (result?.path) window.location.assign(result.path)
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    void (isSent ? verify(code) : send())
  }

  const handleCodeChange = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, CODE_LENGTH)
    setCode(digits)
    setError(undefined)
    if (digits.length === CODE_LENGTH) void verify(digits)
  }

  return (
    <div className="w-full max-w-sm" data-testid="email-sign-in">
      <h1 className="mb-2 text-2xl font-bold">
        {isSent ? "Enter your code" : "Sign in"}
      </h1>
      <p className="mb-6 text-sm text-muted-foreground" aria-live="polite">
        {isSent ? (
          <>
            We sent a 6-digit code to{" "}
            <strong className="break-words text-foreground">{email}</strong>.
            Type it here, or tap the link in the email. Not there? Check your
            spam folder.
          </>
        ) : (
          "We'll email you a code, so there's no password to remember. New here? This creates your account."
        )}
      </p>

      <ValidatedForm
        key={isSent ? "code" : "email"}
        onSubmit={handleSubmit}
        className="flex flex-col gap-4"
      >
        {isSent ? (
          <label>
            <span className="mb-1 block text-sm font-medium">Code</span>
            <ValidatedField label="Code">
              <input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                required
                value={code}
                readOnly={pending === "verify"}
                onChange={(event) => handleCodeChange(event.target.value)}
                className={`${FIELD} text-center text-2xl font-semibold tracking-[0.4em]`}
                data-testid="code-input"
              />
            </ValidatedField>
          </label>
        ) : (
          <label>
            <span className="mb-1 block text-sm font-medium">Email</span>
            <ValidatedField label="Email">
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                readOnly={!!pending}
                onChange={(event) => setEmail(event.target.value)}
                className={FIELD}
                data-testid="email-input"
              />
            </ValidatedField>
          </label>
        )}

        {error && (
          <p
            role="alert"
            className="text-sm text-destructive"
            data-testid="sign-in-error"
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={!!pending}
          className={BUTTON}
          data-testid="sign-in-button"
        >
          {pending && <LoadingSpinner />}
          {pending === "verify"
            ? "Signing you in…"
            : pending
            ? "Sending…"
            : isSent
            ? "Sign in"
            : "Email me a code"}
        </button>
      </ValidatedForm>

      {isSent && (
        <div className="mt-4 flex flex-wrap justify-between gap-x-6 gap-y-2 text-sm">
          <button
            type="button"
            disabled={!!pending || resendIn > 0}
            onClick={send}
            className={LINK}
            data-testid="resend-button"
          >
            {resendIn > 0
              ? `Send a new code in ${resendIn}s`
              : "Send a new code"}
          </button>
          <button
            type="button"
            disabled={!!pending}
            onClick={() => {
              setIsSent(false)
              setError(undefined)
            }}
            className={LINK}
            data-testid="change-email-button"
          >
            Change email
          </button>
        </div>
      )}
    </div>
  )
}
