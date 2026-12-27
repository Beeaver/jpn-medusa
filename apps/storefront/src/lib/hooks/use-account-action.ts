import { OFFLINE_ERROR } from "@lib/constants"
import { useTransition } from "react"
import { useNudge } from "./use-nudge"

/**
 * Runs a server action the way the @xsite account forms expect: as a promise
 * that rejects with a message for the customer.
 */
export function useAccountAction() {
  // The refreshed page comes back with the result.
  const [isPending, startTransition] = useTransition()
  useNudge(isPending)

  return (action: () => Promise<{ error: string | null }>) =>
    new Promise<void>((resolve, reject) =>
      startTransition(async () => {
        // An action only rejects itself when the server can't be reached.
        const { error } = await action().catch(() => ({ error: OFFLINE_ERROR }))
        if (error) reject(new Error(error))
        else resolve()
      })
    )
}
