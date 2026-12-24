import { requireDatabase } from "../../../../lib/saleor-migration/connection"
import { buildOverview, defaultSettings } from "../../../../lib/saleor-migration/overview"
import { SaleorSource } from "../../../../lib/saleor-migration/source"
import { MigrationStore } from "../../../../lib/saleor-migration/store"
import { handle, pageState, requireIdle } from "../helpers"

/** Reads Saleor and saves what an import would bring. Imports nothing. */
export const POST = handle(async (req) => {
  requireIdle()
  const source = new SaleorSource(requireDatabase())
  const store = new MigrationStore(req.scope)
  let settings = await store.read("settings")
  if (!settings) {
    settings = await defaultSettings(req.scope, source)
    await store.write("settings", settings)
  }
  await store.write("overview", await buildOverview(source, store, settings))
  return await pageState(req.scope)
})
