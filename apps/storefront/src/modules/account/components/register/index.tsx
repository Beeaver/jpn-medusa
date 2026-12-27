"use client"

import ActionForm from "@modules/common/components/action-form"
import Field, { FIELD } from "../field"
import FormButton from "../form-button"
import PasswordField from "../password-field"
import { LOGIN_VIEW } from "@modules/account/templates/login-template"
import ErrorMessage from "@modules/checkout/components/error-message"
import { signup } from "@lib/data/customer"
import { useActionForm } from "@lib/hooks/use-action-form"

type Props = {
  setCurrentView: (view: LOGIN_VIEW) => void
}

const Register = ({ setCurrentView }: Props) => {
  const { state: message, offlineError, form } = useActionForm(signup, null)

  return (
    <div className="w-full max-w-sm" data-testid="register-page">
      <h1 className="mb-6 text-2xl font-bold">Create an account</h1>
      {message?.state === "verification_required" && (
        <p
          className="mb-6 bg-muted p-4 text-sm"
          data-testid="register-verification-message"
        >
          We sent a verification link to <strong>{message.email}</strong>.
          Please check your inbox to verify your email, then sign in.
        </p>
      )}
      <ActionForm className="flex flex-col gap-4" form={form}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="First name">
            <input
              name="first_name"
              required
              autoComplete="given-name"
              className={FIELD}
              data-testid="first-name-input"
            />
          </Field>
          <Field label="Last name">
            <input
              name="last_name"
              required
              autoComplete="family-name"
              className={FIELD}
              data-testid="last-name-input"
            />
          </Field>
        </div>
        <Field label="Email">
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            className={FIELD}
            data-testid="email-input"
          />
        </Field>
        <Field label="Phone" isOptional>
          <input
            name="phone"
            type="tel"
            autoComplete="tel"
            className={FIELD}
            data-testid="phone-input"
          />
        </Field>
        <PasswordField autoComplete="new-password" />
        <ErrorMessage
          error={
            offlineError ?? (message?.state === "error" ? message.error : null)
          }
          data-testid="register-error"
        />
        <FormButton
          className="w-full uppercase"
          pendingText="Creating your account…"
          data-testid="register-button"
        >
          Create account
        </FormButton>
      </ActionForm>
      <p className="mt-6 text-center text-sm">
        Already have an account?{" "}
        <button
          type="button"
          onClick={() => setCurrentView(LOGIN_VIEW.SIGN_IN)}
          className="underline underline-offset-4"
        >
          Sign in
        </button>
      </p>
    </div>
  )
}

export default Register
