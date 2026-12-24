import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import { LegacyEmailPassAuthService } from "./service"

export default ModuleProvider(Modules.AUTH, {
  services: [LegacyEmailPassAuthService as any],
})
