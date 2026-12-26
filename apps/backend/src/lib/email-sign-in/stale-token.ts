import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  getAuthContextFromJwtToken,
  isTokenIssuedBeforeCredentialsUpdate,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

/**
 * Signs out customers whose password was changed or removed after their token
 * was issued. Medusa does this for session cookies only, but the storefront
 * uses tokens. Without it, whoever registered someone else's email would stay
 * in that account after the owner proved the email.
 */
export async function dropStaleCustomerToken(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  if (!req.headers.authorization) {
    return next()
  }
  const { http } = req.scope.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
    .projectConfig
  const authContext = getAuthContextFromJwtToken(
    req.headers.authorization,
    http.jwtSecret!,
    ["bearer"],
    ["customer"],
    http.jwtPublicKey,
    http.jwtVerifyOptions ?? http.jwtOptions
  )
  const authProvider = (authContext as { auth_provider?: string } | null)
    ?.auth_provider
  if (!authContext?.auth_identity_id || !authProvider) {
    return next()
  }

  const auth = req.scope.resolve(Modules.AUTH)
  const [providerIdentity] = await auth.listProviderIdentities({
    auth_identity_id: authContext.auth_identity_id,
    provider: authProvider,
  } as Parameters<typeof auth.listProviderIdentities>[0])
  if (
    await isTokenIssuedBeforeCredentialsUpdate(auth, {
      authContext,
      authProvider,
      providerIdentity,
    })
  ) {
    // Continues as a visitor; routes that need a customer answer 401.
    delete req.headers.authorization
  }
  return next()
}
