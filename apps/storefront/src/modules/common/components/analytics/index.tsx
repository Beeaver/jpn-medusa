"use client"

import { usePathname } from "next/navigation"
import Script from "next/script"

const GA_ID = process.env.NEXT_PUBLIC_GA_ID

/** The addresses of these pages let whoever has them in, so Google must not get them. */
const PRIVATE_PAGE = /^\/[^/]+\/(sign-in|verify-account|team|order)(\/|$)/

/** Google Analytics, when the store has a measurement ID. */
export default function Analytics() {
  const pathname = usePathname()

  if (!GA_ID || PRIVATE_PAGE.test(pathname)) {
    return null
  }

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
        strategy="afterInteractive"
      />
      <Script id="google-analytics" strategy="afterInteractive">
        {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${GA_ID}');`}
      </Script>
    </>
  )
}
