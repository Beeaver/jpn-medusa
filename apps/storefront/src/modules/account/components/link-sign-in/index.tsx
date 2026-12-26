"use client"

import { signInWithLink } from "@lib/data/sign-in"
import LoginTemplate from "@modules/account/templates/login-template"
import { LoadingSpinner } from "@xsite/common/client"
import { useParams } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"

type LinkSignInProps = {
  token: string
  /**
   * The email was asked for in this browser, so sign in straight away.
   * Otherwise wait for a tap: mail scanners open links too, which would use
   * this one up, and nobody should land in an account by opening a link that
   * someone else sent them.
   */
  isSameBrowser: boolean
  isEmailAvailable: boolean
}

/** The page behind the link in the sign-in email. */
export default function LinkSignIn({
  token,
  isSameBrowser,
  isEmailAvailable,
}: LinkSignInProps) {
  const channel = useParams().countryCode as string
  const [isPending, setIsPending] = useState(isSameBrowser)
  const [error, setError] = useState<string>()
  const started = useRef(false)

  const signIn = useCallback(async () => {
    if (started.current) return
    started.current = true
    setIsPending(true)

    const result = await signInWithLink(token, channel).catch(() => ({
      error: "We couldn't reach the store. Please open the link again.",
      path: undefined,
    }))
    if (result.path) {
      // Replaces this address, so Back doesn't return to a used link.
      window.location.replace(result.path)
      return
    }
    setError(result.error)
    setIsPending(false)
  }, [token, channel])

  useEffect(() => {
    if (isSameBrowser) void signIn()
  }, [isSameBrowser, signIn])

  if (error) {
    return (
      <>
        <p
          role="alert"
          className="max-w-sm px-4 pt-8 text-sm text-destructive small:px-8"
          data-testid="link-error"
        >
          {error}
        </p>
        <LoginTemplate isEmailAvailable={isEmailAvailable} />
      </>
    )
  }

  return (
    <div className="w-full max-w-sm px-4 py-8 small:px-8">
      <h1 className="mb-2 text-2xl font-bold">Sign in</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        Continue to your Jersey Pasal Nepal account.
      </p>
      <button
        type="button"
        onClick={signIn}
        disabled={isPending}
        className="min-h-12 w-full bg-primary px-4 font-semibold uppercase text-primary-foreground disabled:opacity-60"
        data-testid="link-sign-in-button"
      >
        {isPending && <LoadingSpinner />}
        {isPending ? "Signing you in…" : "Sign in"}
      </button>
    </div>
  )
}
