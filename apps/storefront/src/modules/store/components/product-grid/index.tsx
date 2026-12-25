"use client"

import type { ProductCard } from "@lib/catalogue/filters"
import ProductPreview from "@modules/products/components/product-preview"
import SkeletonProductPreview from "@modules/skeletons/components/skeleton-product-preview"
import { motion, useReducedMotion } from "motion/react"
import { usePathname, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"

/** After this many automatic loads a button asks, so the footer can be reached. */
const AUTO_LOADS = 4
/** Starts loading this far before the end of the list. */
const LOAD_AHEAD = "900px"

type Loaded = { cards: ProductCard[]; page: number }

/** Lists as far as they were scrolled, to show again after the back button. */
const visited = new Map<string, Loaded>()

const HISTORY_KEY = "productList"

/**
 * The list, when the visitor is coming back to it. Its entry in the browser
 * history is marked, which a new visit through a link doesn't have.
 */
const getVisited = (source: string) =>
  typeof window !== "undefined" &&
  window.history.state?.[HISTORY_KEY] === source
    ? visited.get(source)
    : undefined

export default function ProductGrid({
  cards: firstCards,
  page: firstPage,
  pageSize,
  count,
  source,
}: {
  cards: ProductCard[]
  page: number
  pageSize: number
  count: number
  /** Address of the next products, without the page number. */
  source: string
}) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const reducedMotion = useReducedMotion()
  const [{ cards, page }, setLoaded] = useState<Loaded>(() => {
    const kept = getVisited(source)
    return kept && kept.page > firstPage
      ? kept
      : { cards: firstCards, page: firstPage }
  })
  const [initialCount] = useState(cards.length)
  const [autoLoads, setAutoLoads] = useState(0)
  const [status, setStatus] = useState<"idle" | "loading" | "failed">("idle")
  const isLoading = useRef(false)
  const end = useRef<HTMLDivElement>(null)
  const hasMore = page * pageSize < count

  const pageAddress = (number: number) => {
    const params = new URLSearchParams(searchParams)
    params.set("page", String(number))
    return `${pathname}?${params}`
  }

  const loadMore = useCallback(async () => {
    if (isLoading.current) return
    isLoading.current = true
    setStatus("loading")

    try {
      const response = await fetch(`${source}&page=${page + 1}`)
      if (!response.ok) throw new Error(`Status ${response.status}`)
      const { cards: next }: { cards: ProductCard[] } = await response.json()
      const known = new Set(cards.map(({ id }) => id))
      const loaded = {
        cards: [...cards, ...next.filter(({ id }) => !known.has(id))],
        page: page + 1,
      }
      visited.set(source, loaded)
      setLoaded(loaded)
      setStatus("idle")
    } catch {
      setStatus("failed")
    } finally {
      isLoading.current = false
    }
  }, [cards, page, source])

  // The router's own fields are kept, so it doesn't see this as a navigation.
  useEffect(() => {
    window.history.replaceState(
      { ...window.history.state, [HISTORY_KEY]: source },
      ""
    )
  }, [source, cards])

  const loadsItself = hasMore && status === "idle" && autoLoads < AUTO_LOADS

  useEffect(() => {
    const element = end.current
    if (!element || !loadsItself) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setAutoLoads((n) => n + 1)
          void loadMore()
        }
      },
      { rootMargin: LOAD_AHEAD }
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [loadsItself, loadMore])

  return (
    <>
      <ul
        className="grid w-full grid-cols-2 gap-3 small:grid-cols-3 small:gap-3.5 medium:grid-cols-4"
        data-testid="products-list"
      >
        {cards.map((card, index) => (
          <motion.li
            key={card.id}
            // The first products are in the page itself and must show at once.
            initial={
              index < initialCount || reducedMotion
                ? false
                : { opacity: 0, y: 24 }
            }
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "0px 0px -40px 0px" }}
            transition={{
              duration: 0.45,
              delay: (index % 4) * 0.05,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            <ProductPreview card={card} />
          </motion.li>
        ))}
        {status === "loading" &&
          Array.from(
            { length: Math.min(pageSize, count - cards.length) },
            (_, index) => (
              <li key={`loading-${index}`} aria-hidden>
                <SkeletonProductPreview />
              </li>
            )
          )}
      </ul>
      <div ref={end} />
      <div
        className="mt-10 flex flex-col items-center gap-4 text-sm text-muted-foreground"
        data-testid="listing-progress"
      >
        <p role="status">
          {status === "failed"
            ? "We couldn't load more products. Check your connection."
            : `Showing ${cards.length} of ${count} products`}
        </p>
        {hasMore && (
          <a
            href={pageAddress(page + 1)}
            aria-disabled={status === "loading"}
            onClick={(event) => {
              event.preventDefault()
              setAutoLoads(0)
              void loadMore()
            }}
            className="border border-foreground px-8 py-3 font-medium text-foreground transition-colors duration-200 hover:bg-foreground hover:text-background aria-disabled:opacity-50"
          >
            {status === "loading"
              ? "Loading…"
              : status === "failed"
              ? "Try again"
              : "Show more"}
          </a>
        )}
      </div>
    </>
  )
}
