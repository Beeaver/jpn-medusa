import { MedusaService } from "@medusajs/framework/utils"
import JerseyProduct from "./models/jersey-product"
import JerseySettings from "./models/jersey-settings"
import SizeGuide from "./models/size-guide"

export default class JerseyOptionsModuleService extends MedusaService({
  JerseyProduct,
  JerseySettings,
  SizeGuide,
}) {}
