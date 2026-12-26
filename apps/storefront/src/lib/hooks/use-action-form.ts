"use client"

import { OFFLINE_ERROR } from "@lib/constants"
import { unstable_rethrow } from "next/navigation"
import { useRef, useState, useTransition } from "react"

/**
 * Runs a server action for an `ActionForm`. Unlike `useActionState`, it ignores
 * a second submit while one is running, and turns a lost connection into an
 * error to show instead of the error page.
 */
export function useActionForm<State>(
  action: (state: State, data: FormData) => Promise<State>,
  initialState: State
) {
  const [state, setState] = useState(initialState)
  const [isOffline, setIsOffline] = useState(false)
  const [isPending, startTransition] = useTransition()
  const isRunning = useRef(false)

  const submit = (data: FormData) => {
    if (isRunning.current) return
    isRunning.current = true

    startTransition(async () => {
      try {
        const next = await action(state, data)
        startTransition(() => {
          setState(next)
          setIsOffline(false)
        })
      } catch (error) {
        // Redirects are thrown too, and belong to Next.js.
        unstable_rethrow(error)
        startTransition(() => setIsOffline(true))
      } finally {
        isRunning.current = false
      }
    })
  }

  return {
    state,
    /** Message for a request that never got an answer. */
    offlineError: isOffline ? OFFLINE_ERROR : null,
    form: { submit, isPending },
  }
}

export type ActionFormHandle = ReturnType<typeof useActionForm>["form"]
