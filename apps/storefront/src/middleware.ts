import { DEFAULT_CHANNEL, getChannel } from "@lib/channels"
import { NextRequest, NextResponse } from "next/server"

/**
 * Channel routing, matching the Saleor storefront's URLs.
 *
 * - /<channel>/...  is served as is (app/[countryCode] holds the channel slug).
 * - /               redirects to the default channel (/main).
 * - Any other path  redirects permanently into the default channel, so
 *                   /products/x becomes /main/products/x.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (pathname.includes(".")) {
    return NextResponse.next()
  }

  const firstSegment = pathname.split("/")[1]

  if (getChannel(firstSegment)) {
    // Saleor had product addresses with capitals. The import made them small.
    if (/^\/[^/]+\/products\/[^/]*[A-Z]/.test(pathname)) {
      const lowerCase = request.nextUrl.clone()
      lowerCase.pathname = pathname.toLowerCase()

      return NextResponse.redirect(lowerCase, 308)
    }

    const response = NextResponse.next()

    if (!request.cookies.get("_medusa_cache_id")) {
      response.cookies.set("_medusa_cache_id", crypto.randomUUID(), {
        maxAge: 60 * 60 * 24,
      })
    }

    return response
  }

  const target = request.nextUrl.clone()
  target.pathname =
    pathname === "/"
      ? `/${DEFAULT_CHANNEL.slug}`
      : `/${DEFAULT_CHANNEL.slug}${pathname}`

  return NextResponse.redirect(target, pathname === "/" ? 307 : 308)
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|images|assets|png|svg|jpg|jpeg|gif|webp).*)",
  ],
}
