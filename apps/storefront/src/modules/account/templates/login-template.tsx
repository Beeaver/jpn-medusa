"use client"

import { useState } from "react"

import EmailSignIn from "@modules/account/components/email-sign-in"
import Register from "@modules/account/components/register"
import Login from "@modules/account/components/login"

export enum LOGIN_VIEW {
  EMAIL = "email",
  SIGN_IN = "sign-in",
  REGISTER = "register",
}

type LoginTemplateProps = {
  /** Whether the shop can send codes. Passwords are the fallback. */
  isEmailAvailable: boolean
  /** Page to open after signing in, such as /checkout. */
  next?: string
}

const LoginTemplate = ({ isEmailAvailable, next }: LoginTemplateProps) => {
  const [currentView, setCurrentView] = useState(
    isEmailAvailable ? LOGIN_VIEW.EMAIL : LOGIN_VIEW.SIGN_IN
  )
  const isEmail = currentView === LOGIN_VIEW.EMAIL

  return (
    <div className="flex w-full flex-col items-start gap-6 px-4 py-8 small:px-8">
      {isEmail ? (
        <EmailSignIn next={next} />
      ) : currentView === LOGIN_VIEW.SIGN_IN ? (
        <Login setCurrentView={setCurrentView} />
      ) : (
        <Register setCurrentView={setCurrentView} />
      )}
      {isEmailAvailable && (
        <button
          type="button"
          onClick={() =>
            setCurrentView(isEmail ? LOGIN_VIEW.SIGN_IN : LOGIN_VIEW.EMAIL)
          }
          className="w-full max-w-sm py-2 text-center text-sm underline underline-offset-4"
          data-testid="switch-sign-in-method"
        >
          {isEmail ? "Use a password instead" : "Email me a code instead"}
        </button>
      )}
    </div>
  )
}

export default LoginTemplate
