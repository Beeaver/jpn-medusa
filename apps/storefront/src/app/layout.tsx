import { getBaseURL } from "@lib/util/env"
import Analytics from "@modules/common/components/analytics"
import { Metadata } from "next"
import { Inter, Kanit } from "next/font/google"
import "styles/globals.css"

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" })
const kanit = Kanit({
  subsets: ["latin"],
  weight: "800",
  style: "italic",
  variable: "--font-kanit",
})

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
    <html
      lang="en"
      data-mode="light"
      className={`${inter.variable} ${kanit.variable}`}
    >
      <body>
        <main className="relative">{props.children}</main>
        <Analytics />
      </body>
    </html>
  )
}
