import { Module } from "@medusajs/framework/utils"
import SaleorArchiveModuleService from "./service"

export const SALEOR_ARCHIVE_MODULE = "saleorArchive"

export default Module(SALEOR_ARCHIVE_MODULE, {
  service: SaleorArchiveModuleService,
})
