import { Module } from "@medusajs/framework/utils"
import EmailSignInModuleService from "./service"

export const EMAIL_SIGN_IN_MODULE = "emailSignIn"

export default Module(EMAIL_SIGN_IN_MODULE, {
  service: EmailSignInModuleService,
})
