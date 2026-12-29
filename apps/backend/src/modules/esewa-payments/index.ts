import { Module } from "@medusajs/framework/utils"
import EsewaPaymentsModuleService from "./service"

export const ESEWA_PAYMENTS_MODULE = "esewaPayments"

export default Module(ESEWA_PAYMENTS_MODULE, {
  service: EsewaPaymentsModuleService,
})
