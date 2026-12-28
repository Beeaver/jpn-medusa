import { isEmailSignInAvailable } from "@lib/data/sign-in"
import LoginTemplate from "@modules/account/templates/login-template"

type Props = {
  params: Promise<{ path: string[] }>
  searchParams: Promise<{ team?: string }>
}

/**
 * Signed-out customers who open any other account page, such as an order from
 * an email, sign in there and stay on that page.
 */
export default async function LoginOnPage(props: Props) {
  const { path } = await props.params
  const { team } = await props.searchParams
  const query = team ? `?${new URLSearchParams({ team })}` : ""

  return (
    <LoginTemplate
      isEmailAvailable={await isEmailSignInAvailable()}
      next={`/account/${path.join("/")}${query}`}
    />
  )
}
