import { MedusaService } from "@medusajs/framework/utils"
import { SaleorMigrationEntry } from "./models/entry"
import { SaleorMigrationState } from "./models/state"

export default class SaleorMigrationModuleService extends MedusaService({
  SaleorMigrationEntry,
  SaleorMigrationState,
}) {}
