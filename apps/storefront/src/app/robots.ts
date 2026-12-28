import { CHANNELS } from "@lib/channels"
import { getBaseURL } from "@lib/util/env"
import type { MetadataRoute } from "next"

export default function robots(): MetadataRoute.Robots {
  if (process.env.NEXT_PUBLIC_NOINDEX === "true") {
    return { rules: { userAgent: "*", disallow: "/" } }
  }

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: CHANNELS.flatMap(({ slug }) =>
        ["checkout", "account", "cart"].map((page) => `/${slug}/${page}`)
      ),
    },
    host: getBaseURL(),
    sitemap: `${getBaseURL()}/sitemap.xml`,
  }
}
