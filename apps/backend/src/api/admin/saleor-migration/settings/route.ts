import { z } from "@medusajs/framework/zod"
import { requireDatabase } from "../../../../lib/saleor-migration/connection"
import { buildOverview, testMediaBase } from "../../../../lib/saleor-migration/overview"
import { SaleorSource } from "../../../../lib/saleor-migration/source"
import { MigrationStore } from "../../../../lib/saleor-migration/store"
import { MigrationError } from "../../../../lib/saleor-migration/types"
import { handle, pageState, parse, requireIdle } from "../helpers"

const Settings = z.object({
  channels: z.array(z.string().max(255)).min(1),
  warehouses: z.record(z.string(), z.string().max(255)),
  mediaBaseUrl: z.url({ protocol: /^https?$/ }).max(500),
  orderMonths: z.coerce.number().int().min(1).max(240),
})

export const POST = handle(async (req) => {
  requireIdle()
  const settings = parse(Settings, req.body)
  const source = new SaleorSource(requireDatabase())
  const { loaded, tried } = await testMediaBase(source, settings.mediaBaseUrl)
  if (loaded < tried) {
    throw new MigrationError(
      `${loaded} of ${tried} sample images loaded from this image address. Check it and save again.`
    )
  }
  const store = new MigrationStore(req.scope)
  await store.write("settings", settings)
  await store.write("overview", await buildOverview(source, store, settings))
  return await pageState(req.scope)
})
