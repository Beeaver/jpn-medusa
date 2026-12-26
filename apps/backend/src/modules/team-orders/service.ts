import { MedusaService } from "@medusajs/framework/utils"
import TeamOrder from "./models/team-order"
import TeamProduct from "./models/team-product"
import TeamSettings from "./models/team-settings"

export default class TeamOrdersModuleService extends MedusaService({
  TeamOrder,
  TeamProduct,
  TeamSettings,
}) {}
