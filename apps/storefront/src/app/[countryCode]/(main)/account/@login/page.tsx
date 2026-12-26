import { Metadata } from "next"

import { isEmailSignInAvailable } from "@lib/data/sign-in"
import LoginTemplate from "@modules/account/templates/login-template"

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your Jersey Pasal Nepal account.",
}

export default async function Login() {
  return <LoginTemplate isEmailAvailable={await isEmailSignInAvailable()} />
}
