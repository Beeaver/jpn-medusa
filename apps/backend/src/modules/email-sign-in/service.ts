import { MedusaService } from "@medusajs/framework/utils"
import EmailSignInRequest from "./models/request"

export default class EmailSignInModuleService extends MedusaService({
  EmailSignInRequest,
}) {}
