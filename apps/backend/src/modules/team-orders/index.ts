import { Module } from "@medusajs/framework/utils"
import TeamOrdersModuleService from "./service"

export const TEAM_ORDERS_MODULE = "teamOrders"

export default Module(TEAM_ORDERS_MODULE, {
  service: TeamOrdersModuleService,
})
