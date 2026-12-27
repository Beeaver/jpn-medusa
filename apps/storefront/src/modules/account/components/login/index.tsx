import { login } from "@lib/data/customer"
import { useActionForm } from "@lib/hooks/use-action-form"
import { LOGIN_VIEW } from "@modules/account/templates/login-template"
import ErrorMessage from "@modules/checkout/components/error-message"
import ActionForm from "@modules/common/components/action-form"
import Field, { FIELD } from "../field"
import FormButton from "../form-button"
import PasswordField from "../password-field"

type Props = {
  setCurrentView: (view: LOGIN_VIEW) => void
}

const Login = ({ setCurrentView }: Props) => {
  const { state: message, offlineError, form } = useActionForm(login, null)

  return (
    <div className="w-full max-w-sm" data-testid="login-page">
      <h1 className="mb-6 text-2xl font-bold">Sign in</h1>
      {message?.state === "verification_required" && (
        <p
          className="mb-6 bg-muted p-4 text-sm"
          data-testid="login-verification-message"
        >
          We sent a verification link to <strong>{message.email}</strong>.
          Please verify your email, then sign in.
        </p>
      )}
      <ActionForm className="flex flex-col gap-4" form={form}>
        <Field label="Email">
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            className={FIELD}
            data-testid="email-input"
          />
        </Field>
        <PasswordField autoComplete="current-password" />
        <ErrorMessage
          error={
            offlineError ?? (message?.state === "error" ? message.error : null)
          }
          data-testid="login-error-message"
        />
        <FormButton
          data-testid="sign-in-button"
          className="w-full uppercase"
          pendingText="Signing in…"
        >
          Sign in
        </FormButton>
      </ActionForm>
      <p className="mt-6 text-center text-sm">
        New here?{" "}
        <button
          type="button"
          onClick={() => setCurrentView(LOGIN_VIEW.REGISTER)}
          className="underline underline-offset-4"
          data-testid="register-button"
        >
          Create an account
        </button>
      </p>
    </div>
  )
}

export default Login
