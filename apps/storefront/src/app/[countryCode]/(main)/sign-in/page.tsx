import { Metadata } from "next"
import { redirect } from "next/navigation"

import { getSignInRequest } from "@lib/data/cookies"
import { retrieveCustomer } from "@lib/data/customer"
import { isEmailSignInAvailable } from "@lib/data/sign-in"
import { localizedPath } from "@lib/util/localized-path"
import LinkSignIn from "@modules/account/components/link-sign-in"
import LoginTemplate from "@modules/account/templates/login-template"

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false },
  // The address can hold a sign-in link's token.
  referrer: "no-referrer",
}

export default async function SignInPage(props: {
  params: Promise<{ countryCode: string }>
  searchParams: Promise<{ token?: string; next?: string }>
}) {
  const [{ countryCode }, { token, next }, customer, isEmailAvailable] =
    await Promise.all([
      props.params,
      props.searchParams,
      retrieveCustomer(),
      isEmailSignInAvailable(),
    ])

  // A link may be for another account than the one signed in here.
  if (customer && !token) {
    redirect(localizedPath(countryCode, next ?? "/account"))
  }

  return (
    <div className="content-container flex justify-center py-8">
      <div className="w-full max-w-md">
        {token ? (
          <LinkSignIn
            token={token}
            isSameBrowser={token.split(".")[0] === (await getSignInRequest())}
            isEmailAvailable={isEmailAvailable}
          />
        ) : (
          <LoginTemplate isEmailAvailable={isEmailAvailable} next={next} />
        )}
      </div>
    </div>
  )
}
