import { MedusaContainer } from "@medusajs/framework/types"
import { InferTypeOf } from "@medusajs/framework/types"
import { TEAM_ORDERS_MODULE } from "../../modules/team-orders"
import type TeamOrderModel from "../../modules/team-orders/models/team-order"
import type TeamOrdersModuleService from "../../modules/team-orders/service"
import {
  JerseyRole,
  NO_PRICING,
  TeamJersey,
  TeamPlayer,
  TeamPricing,
} from "./rules"

export const teamOrders = (container: MedusaContainer) =>
  container.resolve<TeamOrdersModuleService>(TEAM_ORDERS_MODULE)

type Row = InferTypeOf<typeof TeamOrderModel>
export type TeamOrderRecord = Omit<Row, "jerseys" | "players"> & {
  jerseys: TeamJersey[]
  players: TeamPlayer[]
}

export const asTeamOrder = (row: unknown) => row as TeamOrderRecord

/** Roles by product id, for the products given or all of them. */
export async function listTeamProducts(
  container: MedusaContainer,
  productIds?: string[]
): Promise<Map<string, JerseyRole>> {
  const rows = await teamOrders(container).listTeamProducts(
    productIds ? { product_id: productIds } : {},
    { take: null }
  )
  return new Map(rows.map((row) => [row.product_id, row.role]))
}

export async function setTeamProducts(
  container: MedusaContainer,
  productIds: string[],
  role: JerseyRole | null
) {
  const service = teamOrders(container)
  const existing = await service.listTeamProducts(
    { product_id: productIds },
    { take: null }
  )
  if (!role) {
    await service.deleteTeamProducts(existing.map((row) => row.id))
    return
  }
  const known = new Set(existing.map((row) => row.product_id))
  await service.updateTeamProducts(existing.map(({ id }) => ({ id, role })))
  await service.createTeamProducts(
    productIds
      .filter((id) => !known.has(id))
      .map((product_id) => ({ product_id, role }))
  )
}

const SETTINGS_ID = "teamset_store"

export async function getPricing(
  container: MedusaContainer
): Promise<TeamPricing> {
  const [row] = await teamOrders(container).listTeamSettings(
    { id: SETTINGS_ID },
    { take: 1 }
  )
  if (!row) {
    return NO_PRICING
  }
  const { min_quantity, printing_charge, discount_percent, discount_from } = row
  return { min_quantity, printing_charge, discount_percent, discount_from }
}

export async function setPricing(
  container: MedusaContainer,
  pricing: TeamPricing
) {
  const service = teamOrders(container)
  const [row] = await service.listTeamSettings({ id: SETTINGS_ID }, { take: 1 })
  if (row) {
    await service.updateTeamSettings({ id: SETTINGS_ID, ...pricing })
  } else {
    await service.createTeamSettings({ id: SETTINGS_ID, ...pricing })
  }
}
