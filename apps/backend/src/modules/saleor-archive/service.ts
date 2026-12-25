import { MedusaService } from "@medusajs/framework/utils"
import { SaleorArchiveRecord } from "./models/record"

export default class SaleorArchiveModuleService extends MedusaService({
  SaleorArchiveRecord,
}) {}
