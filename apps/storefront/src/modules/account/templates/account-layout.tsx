import { ReactNode } from "react"
import AccountNav from "../components/account-nav"

/** Account pages next to their menu, or signing in without one. */
export default function AccountLayout({
  isSignedIn,
  children,
}: {
  isSignedIn: boolean
  children: ReactNode
}) {
  if (!isSignedIn) {
    return (
      <div
        className="mx-auto flex w-full max-w-md justify-center py-6"
        data-testid="account-page"
      >
        {children}
      </div>
    )
  }

  return (
    <div
      className="mx-auto grid w-full max-w-6xl gap-8 px-5 py-6 md:px-8 small:grid-cols-[12rem_minmax(0,1fr)] small:gap-12 small:py-12"
      data-testid="account-page"
    >
      <AccountNav />
      <div className="min-w-0">{children}</div>
    </div>
  )
}
