import type {
  AuthenticationInput,
  AuthenticationResponse,
  AuthIdentityDTO,
  AuthIdentityProviderService,
} from "@medusajs/framework/types"
import emailpass from "@medusajs/medusa/auth-emailpass"
import { isDjangoHash, verifyDjangoPassword } from "./django-password"

// Medusa exports the provider only through its module definition.
const EmailPassAuthService = (emailpass as any).services[0] as new (
  ...args: any[]
) => any

/**
 * Medusa's email and password sign-in, which also accepts the password hashes
 * imported from Saleor (Django PBKDF2). The first successful sign-in with an
 * old password replaces its hash with a Medusa one.
 *
 * It keeps the "emailpass" identifier, so routes, resets and existing
 * identities work as before.
 */
export class LegacyEmailPassAuthService extends EmailPassAuthService {
  static identifier = "emailpass"
  static DISPLAY_NAME = "Email/Password Authentication"

  async authenticate(
    userData: AuthenticationInput,
    authIdentityService: AuthIdentityProviderService
  ): Promise<AuthenticationResponse> {
    const response = await super.authenticate(userData, authIdentityService)
    if (response.success) {
      const { email, password } = userData.body as Record<string, string>
      await this.upgradeHash(email, password, authIdentityService)
    }
    return response
  }

  // Overrides Medusa's check, which authenticate and register both use.
  async isPasswordMatch_(
    password: string,
    authIdentity?: AuthIdentityDTO
  ): Promise<boolean> {
    const stored = this.storedHash(authIdentity)
    if (isDjangoHash(stored)) {
      return await verifyDjangoPassword(password, stored)
    }
    return await super.isPasswordMatch_(password, authIdentity)
  }

  private storedHash(authIdentity?: AuthIdentityDTO): unknown {
    return authIdentity?.provider_identities?.find(
      (identity) => identity.provider === this.provider
    )?.provider_metadata?.password
  }

  private async upgradeHash(
    email: string,
    password: string,
    authIdentityService: AuthIdentityProviderService
  ): Promise<void> {
    try {
      const identity = await authIdentityService.retrieve({ entity_id: email })
      if (isDjangoHash(this.storedHash(identity))) {
        await this.update({ entity_id: email, password }, authIdentityService)
      }
    } catch (error) {
      // The customer is signed in either way; the next sign-in tries again.
      this.logger_.warn(
        `Could not upgrade an imported password: ${(error as Error).message}`
      )
    }
  }
}
