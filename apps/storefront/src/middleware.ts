import { HttpTypes } from "@medusajs/types"
import { NextRequest, NextResponse } from "next/server"

const BACKEND_URL =
  process.env.MEDUSA_BACKEND_URL || process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL
const PUBLISHABLE_API_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY
const DEFAULT_REGION = (
  process.env.NEXT_PUBLIC_DEFAULT_REGION || "np"
).toLowerCase()

const regionMapCache = {
  regionMap: new Map<string, HttpTypes.StoreRegion>(),
  regionMapUpdated: Date.now(),
}

async function getRegionMap(cacheId: string) {
  const { regionMap, regionMapUpdated } = regionMapCache

  if (!BACKEND_URL) {
    throw new Error(
      "Middleware.ts: Error fetching regions. Did you set up regions in your Medusa Admin and define a NEXT_PUBLIC_MEDUSA_BACKEND_URL environment variable."
    )
  }

  if (
    !regionMap.keys().next().value ||
    regionMapUpdated < Date.now() - 3600 * 1000
  ) {
    // Fetch regions from Medusa. We can't use the JS client here because middleware is running on Edge and the client needs a Node environment.
    const response = await fetch(`${BACKEND_URL}/store/regions`, {
      method: "GET",
      headers: {
        "x-publishable-api-key": PUBLISHABLE_API_KEY!,
      },
      next: {
        revalidate: 3600,
        tags: [`regions-${cacheId}`],
      },
      cache: "force-cache",
    })

    if (!response.ok) {
      throw new Error(`Backend returned ${response.status}`)
    }

    const json = await response.json()

    const { regions } = json

    if (!regions?.length) {
      return new Map<string, HttpTypes.StoreRegion>()
    }

    // Create a map of country codes to regions.
    regions.forEach((region: HttpTypes.StoreRegion) => {
      region.countries?.forEach((c) => {
        regionMapCache.regionMap.set(c.iso_2 ?? "", region)
      })
    })

    regionMapCache.regionMapUpdated = Date.now()
  }

  return regionMapCache.regionMap
}

/**
 * Single-country routing for Jersey Pasal Nepal.
 *
 * - Old Saleor storefront URLs under /main/* get a permanent redirect to the
 *   same path without /main (handles are kept identical in the import).
 * - /np/* (the default country) is redirected to the clean URL.
 * - Clean URLs are rewritten internally to /np/* so app/[countryCode] serves
 *   them, while the browser keeps the clean URL.
 */
export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl

  if (pathname.includes(".")) {
    return NextResponse.next()
  }

  if (pathname === "/main" || pathname.startsWith("/main/")) {
    const target = request.nextUrl.clone()
    target.pathname = pathname.slice("/main".length) || "/"
    return NextResponse.redirect(target, 301)
  }

  const cacheIdCookie = request.cookies.get("_medusa_cache_id")
  const cacheId = cacheIdCookie?.value || crypto.randomUUID()

  const withCacheCookie = (response: NextResponse) => {
    if (!cacheIdCookie) {
      response.cookies.set("_medusa_cache_id", cacheId, {
        maxAge: 60 * 60 * 24,
      })
    }
    return response
  }

  const firstSegment = pathname.split("/")[1]?.toLowerCase()

  if (firstSegment === DEFAULT_REGION) {
    const target = request.nextUrl.clone()
    target.pathname = pathname.slice(DEFAULT_REGION.length + 1) || "/"
    return NextResponse.redirect(target, 308)
  }

  const regionMap = await getRegionMap(cacheId)

  // Another configured country keeps its prefix.
  if (firstSegment && regionMap.has(firstSegment)) {
    return withCacheCookie(NextResponse.next())
  }

  const rewritePath = pathname === "/" ? "" : pathname
  const target = new URL(
    `/${DEFAULT_REGION}${rewritePath}${search}`,
    request.nextUrl.origin
  )

  return withCacheCookie(NextResponse.rewrite(target))
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|images|assets|png|svg|jpg|jpeg|gif|webp).*)",
  ],
}
