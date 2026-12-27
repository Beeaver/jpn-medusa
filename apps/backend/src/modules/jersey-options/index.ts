import { Module } from "@medusajs/framework/utils"
import JerseyOptionsModuleService from "./service"

export const JERSEY_OPTIONS_MODULE = "jerseyOptions"

export default Module(JERSEY_OPTIONS_MODULE, {
  service: JerseyOptionsModuleService,
})
