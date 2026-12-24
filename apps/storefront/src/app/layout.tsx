import { getBaseURL } from "@lib/util/env"
import { Metadata } from "next"
import "styles/globals.css"

// Beta must not be indexed next to the live store.
const noIndex = process.env.NEXT_PUBLIC_NOINDEX === "true"

export const metadata: Metadata = {
  metadataBase: new URL(getBaseURL()),
  title: { default: "Jersey Pasal Nepal", template: "%s" },
  description:
    "Your ultimate destination for premium sports jerseys and apparels.",
  ...(noIndex ? { robots: { index: false, follow: false } } : {}),
}

export default function RootLayout(props: { children: React.ReactNode }) {
  return (
    <html lang="en" data-mode="light">
      <body>
        <main className="relative">{props.children}</main>
      </body>
    </html>
  )
}
