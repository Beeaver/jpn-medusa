"use client"

import { useAnimate, useReducedMotion } from "motion/react"
import { usePathname } from "next/navigation"
import { ReactNode, useLayoutEffect, useRef } from "react"

/** Fades each new page in. The first page of a visit shows at once. */
export default function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const shown = useRef(pathname)
  const [scope, animate] = useAnimate<HTMLDivElement>()
  const reducedMotion = useReducedMotion()

  useLayoutEffect(() => {
    if (shown.current === pathname) return
    shown.current = pathname
    if (reducedMotion) return

    animate(
      scope.current,
      { opacity: [0, 1] },
      { duration: 0.35, ease: "easeOut" }
    )
  }, [pathname, reducedMotion, animate, scope])

  return <div ref={scope}>{children}</div>
}
