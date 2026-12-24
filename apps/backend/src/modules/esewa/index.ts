import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import EsewaProviderService from "./service"

export default ModuleProvider(Modules.PAYMENT, {
  services: [EsewaProviderService],
})
