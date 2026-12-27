import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { STOCK_LOCATIONS } from "../lib/channels/config"
import { addDelivery } from "../lib/channels/sync"

/**
 * Runs once: adds home delivery to the Pokhara shop, which only had pickup. A
 * new store gets it from initial-data-seed.ts, whichever of the two runs first.
 */
export default async function pokharaHomeDelivery({
  container,
}: {
  container: MedusaContainer
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const pokhara = STOCK_LOCATIONS.find(({ key }) => key === "pokhara")!
  const {
    data: [location],
  } = await query.graph({
    entity: "stock_location",
    fields: ["id", "fulfillment_sets.type"],
    filters: { name: pokhara.name },
  })

  if (!location) {
    logger.info(`No stock location "${pokhara.name}", so no delivery added`)
    return
  }
  if (location.fulfillment_sets?.some((set) => set?.type === "shipping")) {
    logger.info(`${pokhara.name} already has home delivery`)
    return
  }
  await addDelivery(container, pokhara, location.id)
  logger.info(`Added home delivery from ${pokhara.name}`)
}
