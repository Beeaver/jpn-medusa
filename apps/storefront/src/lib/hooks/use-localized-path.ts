"use client"

import { localizedPath } from "@lib/util/localized-path"
import { useParams } from "next/navigation"
import { useCallback } from "react"

/**
 * Prefixes a path for the store the visitor is on. The @xsite components take
 * plain hrefs, so every path handed to them goes through this.
 */
export function useLocalizedPath() {
  const { countryCode } = useParams()

  return useCallback(
    (path: string) => localizedPath(countryCode, path),
    [countryCode]
  )
}
