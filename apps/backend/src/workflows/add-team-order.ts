import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  addToCartWorkflow,
  deleteLineItemsWorkflow,
} from "@medusajs/medusa/core-flows"
import { AddToCartWorkflowInputDTO } from "@medusajs/framework/types"
import { TeamJersey, TeamPlayer, TeamStatus } from "../lib/team-orders/rules"
import { TEAM_ORDERS_MODULE } from "../modules/team-orders"
import type TeamOrdersModuleService from "../modules/team-orders/service"

type NewTeamOrder = {
  id: string
  cart_id: string
  team_name: string
  status: TeamStatus
  sizes_on_order: boolean
  jerseys: TeamJersey[]
  players: TeamPlayer[]
}

type Input = {
  team_order: NewTeamOrder
  items: AddToCartWorkflowInputDTO["items"]
  /** The team order this one takes the place of, with its cart lines. */
  replaces?: { id: string; line_ids: string[] }
}

type Removal = { cart_id: string; id: string; line_ids: string[] }

const createTeamOrderStep = createStep(
  "create-team-order",
  async (teamOrder: NewTeamOrder, { container }) => {
    const service: TeamOrdersModuleService =
      container.resolve(TEAM_ORDERS_MODULE)
    await service.createTeamOrders({
      ...teamOrder,
      jerseys: teamOrder.jerseys as unknown as Record<string, unknown>,
      players: teamOrder.players as unknown as Record<string, unknown>,
    })
    return new StepResponse(teamOrder.id, teamOrder.id)
  },
  async (id, { container }) => {
    if (id) {
      const service: TeamOrdersModuleService =
        container.resolve(TEAM_ORDERS_MODULE)
      await service.deleteTeamOrders(id)
    }
  }
)

const removeTeamOrderStep = createStep(
  "remove-team-order",
  async (id: string, { container }) => {
    const service: TeamOrdersModuleService =
      container.resolve(TEAM_ORDERS_MODULE)
    await service.softDeleteTeamOrders([id])
    return new StepResponse(id, id)
  },
  async (id, { container }) => {
    if (id) {
      const service: TeamOrdersModuleService =
        container.resolve(TEAM_ORDERS_MODULE)
      await service.restoreTeamOrders([id])
    }
  }
)

/** Takes a team order out of a cart: its lines and its players. */
export const removeTeamOrderWorkflow = createWorkflow(
  "remove-team-order-from-cart",
  (input: Removal) => {
    when({ input }, ({ input }) => !!input.line_ids.length).then(() => {
      deleteLineItemsWorkflow.runAsStep({
        input: { cart_id: input.cart_id, ids: input.line_ids },
      })
    })
    removeTeamOrderStep(input.id)
    return new WorkflowResponse(input.id)
  }
)

/**
 * Puts a team order in a cart. When it replaces an earlier one, that one goes
 * only after the new lines are in, so a problem leaves the bag as it was.
 */
export const addTeamOrderWorkflow = createWorkflow(
  "add-team-order-to-cart",
  (input: Input) => {
    const id = createTeamOrderStep(input.team_order)
    addToCartWorkflow.runAsStep({
      input: { cart_id: input.team_order.cart_id, items: input.items },
    })
    when({ input }, ({ input }) => !!input.replaces).then(() => {
      removeTeamOrderWorkflow.runAsStep({
        input: transform({ input }, ({ input }) => ({
          cart_id: input.team_order.cart_id,
          ...input.replaces!,
        })),
      })
    })
    return new WorkflowResponse(id)
  }
)
