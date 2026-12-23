import { MedusaContainer } from "@medusajs/framework"
import { syncStoreTopology } from "../lib/channels/sync"

/**
 * First-boot store setup for Jersey Pasal Nepal (runs once, on the first
 * `medusa db:migrate`). The channels, regions, stock locations and shipping
 * options it creates are defined in src/lib/channels/config.ts.
 *
 * Products, categories, collections and customers come from the Saleor import.
 */
export default async function initial_data_seed({
  container,
}: {
  container: MedusaContainer
}) {
  await syncStoreTopology(container)
}
