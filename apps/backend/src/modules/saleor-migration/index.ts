import { Module } from "@medusajs/framework/utils"
import SaleorMigrationModuleService from "./service"

export const SALEOR_MIGRATION_MODULE = "saleorMigration"

export default Module(SALEOR_MIGRATION_MODULE, {
  service: SaleorMigrationModuleService,
})
