import { useEffect, useReducer } from "react"

/**
 * Now and then the router has loaded a page but never shows it, until the next
 * update of the component tree. While waiting, this gives it one.
 */
export function useNudge(isPending: boolean) {
  const [, nudge] = useReducer((n: number) => n + 1, 0)

  useEffect(() => {
    if (!isPending) return

    const timer = setInterval(nudge, 400)
    return () => clearInterval(timer)
  }, [isPending])
}
