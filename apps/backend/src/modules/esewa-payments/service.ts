import { MedusaService } from "@medusajs/framework/utils"
import EsewaTransaction from "./models/esewa-transaction"

export default class EsewaPaymentsModuleService extends MedusaService({
  EsewaTransaction,
}) {}
