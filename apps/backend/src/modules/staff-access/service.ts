import { MedusaService } from "@medusajs/framework/utils"
import StaffAccess from "./models/staff-access"

export default class StaffAccessModuleService extends MedusaService({
  StaffAccess,
}) {}
