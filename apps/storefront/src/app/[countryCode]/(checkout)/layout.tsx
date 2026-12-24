import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { ArrowLeft } from "lucide-react"
import Image from "next/image"

export default function CheckoutLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <nav className="mx-auto flex h-20 max-w-5xl items-center justify-between px-4 md:px-8">
          <LocalizedClientLink href="/" data-testid="store-link">
            <Image
              src="/logo.png"
              alt="Jersey Pasal Nepal"
              width={200}
              height={48}
              className="h-11 w-auto object-contain"
              priority
            />
          </LocalizedClientLink>
          <LocalizedClientLink
            href="/cart"
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
            data-testid="back-to-cart-link"
          >
            <ArrowLeft className="size-4" />
            Back to your bag
          </LocalizedClientLink>
        </nav>
      </header>
      <div data-testid="checkout-container">{children}</div>
    </div>
  )
}
