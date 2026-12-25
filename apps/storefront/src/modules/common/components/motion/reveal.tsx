"use client"

import { inView, useAnimate, useReducedMotion } from "motion/react"
import { ReactNode, useEffect } from "react"

/**
 * Lets a section rise in when it is scrolled into view. The page from the
 * server always shows it: only a section still below the screen is hidden first.
 */
export default function Reveal({ children }: { children: ReactNode }) {
  const [scope, animate] = useAnimate<HTMLDivElement>()
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    const element = scope.current
    if (reducedMotion || element.getBoundingClientRect().top < innerHeight) {
      return
    }

    animate(element, { opacity: 0, y: 24 }, { duration: 0 })
    const stop = inView(
      element,
      () => {
        animate(
          element,
          { opacity: 1, y: 0 },
          { duration: 0.55, ease: [0.16, 1, 0.3, 1] }
        )
      },
      { margin: "0px 0px -10% 0px" }
    )

    return () => {
      stop()
      element.style.opacity = ""
      element.style.transform = ""
    }
  }, [animate, reducedMotion, scope])

  return <div ref={scope}>{children}</div>
}
