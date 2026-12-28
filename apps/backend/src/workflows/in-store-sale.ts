import type { CreateOrderDTO, LinkDefinition } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  InventoryLevelWorkflowEvents,
  MedusaError,
  Modules,
  OrderStatus,
  OrderWorkflowEvents,
} from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  adjustInventoryLevelsStep,
  cancelOrderFulfillmentStep,
  cancelOrderWorkflow,
  createOrdersStep,
  createRemoteLinkStep,
  emitEventStep,
  registerOrderDeliveryStep,
  registerOrderFulfillmentStep,
  updateOrderTaxLinesWorkflow,
} from "@medusajs/medusa/core-flows"
import { Payment, providerIdOf, SALE_KEY } from "../lib/in-store-sales/shared"
import { AT_THE_COUNTER } from "../modules/shop-payments"

export type StockNeed = {
  variant_id: string
  quantity: number
  inventory: { id: string; required: number }[]
}

export type StockTaken = { inventory_item_id: string; quantity: number }

/** Kept on the fulfillment, which the admin has no way to edit. */
export type SaleRecord = {
  /** What was asked for, to recognise the same sale when it is sent again. */
  request: string
  sold_by: string
  taken: StockTaken[]
}

type SaleOrder = Omit<CreateOrderDTO, "items"> & {
  currency_code: string
  id: string
  items: NonNullable<CreateOrderDTO["items"]>
}

type Input = {
  shop_id: string
  needs: StockNeed[]
  allow_short: boolean
  order: SaleOrder
  payments: Payment[]
  request: string
  sold_by: string
  sold_by_id: string
}

/**
 * Takes the goods out of the shop's stock in one go. With `allow_short` it
 * takes what is free and leaves the count at that, so stock that is set aside
 * for website orders stays theirs and nothing goes below zero.
 */
const takeStockStep = createStep(
  "take-in-store-stock",
  async (
    { shop_id, needs, allow_short }: Pick<Input, "shop_id" | "needs" | "allow_short">,
    { container }
  ) => {
    const inventory = container.resolve(Modules.INVENTORY)
    const ids = [...new Set(needs.flatMap((n) => n.inventory.map((i) => i.id)))]
    if (!ids.length) {
      return new StepResponse<StockTaken[], { shop_id: string; taken: StockTaken[] }>([])
    }
    // Medusa locks the same keys when an order reserves or ships stock.
    const taken = await container.resolve(Modules.LOCKING).execute(
      ids,
      async () => {
        const levels = await inventory.listInventoryLevels(
          { inventory_item_id: ids, location_id: shop_id },
          { take: ids.length }
        )
        const free = new Map(
          levels.map((l) => [
            l.inventory_item_id,
            Math.max(0, Number(l.stocked_quantity) - Number(l.reserved_quantity)),
          ])
        )
        const total = new Map<string, number>()
        for (const need of needs) {
          if (!need.inventory.length) {
            continue
          }
          const sets = Math.min(
            need.quantity,
            ...need.inventory.map((i) =>
              Math.floor((free.get(i.id) ?? 0) / i.required)
            )
          )
          if (sets < need.quantity && !allow_short) {
            throw new MedusaError(
              MedusaError.Types.NOT_ALLOWED,
              "The stock has just changed. Nothing was recorded. Try again."
            )
          }
          for (const { id, required } of need.inventory) {
            free.set(id, (free.get(id) ?? 0) - sets * required)
            total.set(id, (total.get(id) ?? 0) + sets * required)
          }
        }
        const result = [...total].flatMap(([inventory_item_id, quantity]) =>
          quantity ? [{ inventory_item_id, quantity }] : []
        )
        if (result.length) {
          await inventory.adjustInventory(
            result.map((t) => ({
              inventoryItemId: t.inventory_item_id,
              locationId: shop_id,
              adjustment: -t.quantity,
            }))
          )
        }
        return result
      },
      { timeout: 10 }
    )
    return new StepResponse(taken, { shop_id, taken })
  },
  async (done, { container }) => {
    if (!done?.taken.length) {
      return
    }
    const inventory = container.resolve(Modules.INVENTORY)
    await container.resolve(Modules.LOCKING).execute(
      done.taken.map((t) => t.inventory_item_id),
      () =>
        inventory.adjustInventory(
          done.taken.map((t) => ({
            inventoryItemId: t.inventory_item_id,
            locationId: done.shop_id,
            adjustment: t.quantity,
          }))
        ),
      { timeout: 10 }
    )
  }
)

/** Records the money as received, one payment per method. */
const takePaymentStep = createStep(
  "take-in-store-payment",
  async (
    input: { payments: Payment[]; currency_code: string; captured_by: string },
    { container }
  ) => {
    const service = container.resolve(Modules.PAYMENT)
    const { currency_code } = input
    const collection = await service.createPaymentCollections({
      currency_code,
      amount: input.payments.reduce((sum, p) => sum + p.amount, 0),
    })
    const captures: { id: string; amount: number }[] = []
    try {
      for (const { method, amount } of input.payments) {
        const session = await service.createPaymentSession(collection.id, {
          provider_id: providerIdOf(method),
          currency_code,
          amount,
          data: {},
          context: AT_THE_COUNTER as object,
        })
        const payment = await service.authorizePaymentSession(session.id, {})
        const paid = await service.capturePayment({
          payment_id: payment!.id,
          amount,
          captured_by: input.captured_by,
        })
        captures.push({ id: paid.captures![0].id, amount })
      }
    } catch (error) {
      await service.deletePaymentCollections([collection.id])
      throw error
    }
    return new StepResponse(
      { collection_id: collection.id, captures },
      collection.id
    )
  },
  async (id, { container }) => {
    if (id) {
      await container.resolve(Modules.PAYMENT).deletePaymentCollections([id])
    }
  }
)

const addPaidAmountsStep = createStep(
  "add-in-store-paid-amounts",
  async (
    input: {
      order_id: string
      currency_code: string
      captures: { id: string; amount: number }[]
    },
    { container }
  ) => {
    const orders = container.resolve(Modules.ORDER)
    const created = await orders.addOrderTransactions(
      input.captures.map((capture) => ({
        order_id: input.order_id,
        currency_code: input.currency_code,
        amount: capture.amount,
        reference: "capture",
        reference_id: capture.id,
      }))
    )
    return new StepResponse(null, created.map((t) => t.id))
  },
  async (ids, { container }) => {
    if (ids?.length) {
      await container.resolve(Modules.ORDER).deleteOrderTransactions(ids)
    }
  }
)

/** The customer has the goods, so it is delivered from the start. */
const handOverStep = createStep(
  "hand-over-in-store-sale",
  async (
    input: {
      shop_id: string
      created_by: string
      items: { id: string; title: string; quantity: number; sku: string; barcode: string }[]
      record: SaleRecord
    },
    { container }
  ) => {
    const service = container.resolve(Modules.FULFILLMENT)
    const now = new Date()
    const fulfillment = await service.createFulfillment({
      location_id: input.shop_id,
      provider_id: "manual_manual",
      requires_shipping: false,
      packed_at: now,
      delivered_at: now,
      created_by: input.created_by,
      delivery_address: {},
      items: input.items.map(({ id, ...item }) => ({ ...item, line_item_id: id })),
      labels: [],
      order: {},
      metadata: { [SALE_KEY]: input.record },
    })
    return new StepResponse(fulfillment.id, fulfillment.id)
  },
  async (id, { container }) => {
    if (id) {
      const service = container.resolve(Modules.FULFILLMENT)
      await service.updateFulfillment(id, { delivered_at: null })
      await service.cancelFulfillment(id)
      await service.deleteFulfillment(id)
    }
  }
)

/** Tells the rest of Medusa which stock levels changed. */
const announceStockStep = createStep(
  "announce-in-store-stock",
  async (
    input: { shop_id: string; order_id: string; taken: StockTaken[] },
    { container }
  ) => {
    if (input.taken.length) {
      const levels = await container
        .resolve(Modules.INVENTORY)
        .listInventoryLevels(
          {
            inventory_item_id: input.taken.map((t) => t.inventory_item_id),
            location_id: input.shop_id,
          },
          { select: ["id"], take: input.taken.length }
        )
      await container.resolve(Modules.EVENT_BUS).emit(
        levels.map(({ id }) => ({
          name: InventoryLevelWorkflowEvents.UPDATED,
          data: { id, order_id: input.order_id },
        }))
      )
    }
    return new StepResponse(null)
  }
)

export const recordInStoreSaleWorkflow = createWorkflow(
  "record-in-store-sale",
  (input: Input) => {
    const taken = takeStockStep(input)
    const orders = createOrdersStep(
      transform({ input }, ({ input }) => [input.order as CreateOrderDTO])
    )
    const order = transform({ orders }, ({ orders }) => orders[0])
    updateOrderTaxLinesWorkflow.runAsStep({ input: { order_id: order.id } })

    const payment = takePaymentStep({
      payments: input.payments,
      currency_code: input.order.currency_code,
      captured_by: input.sold_by_id,
    })
    const fulfillmentId = handOverStep(
      transform({ input, order, taken }, ({ input, order, taken }) => ({
        shop_id: input.shop_id,
        created_by: input.sold_by_id,
        items: order.items!.map((item) => ({
          id: item.id,
          title: item.variant_title || item.title,
          quantity: Number(item.quantity),
          sku: item.variant_sku ?? "",
          barcode: item.variant_barcode ?? "",
        })),
        record: { request: input.request, sold_by: input.sold_by, taken },
      }))
    )
    createRemoteLinkStep(
      transform({ order, payment, fulfillmentId }, (data): LinkDefinition[] => [
        {
          [Modules.ORDER]: { order_id: data.order.id },
          [Modules.PAYMENT]: { payment_collection_id: data.payment.collection_id },
        },
        {
          [Modules.ORDER]: { order_id: data.order.id },
          [Modules.FULFILLMENT]: { fulfillment_id: data.fulfillmentId },
        },
      ])
    )
    addPaidAmountsStep({
      order_id: order.id,
      currency_code: input.order.currency_code,
      captures: payment.captures,
    })
    const handedOver = transform({ order, fulfillmentId }, (data) => ({
      order_id: data.order.id,
      reference: Modules.FULFILLMENT,
      reference_id: data.fulfillmentId,
      items: data.order.items!.map((i) => ({
        id: i.id,
        quantity: Number(i.quantity),
      })),
    }))
    registerOrderFulfillmentStep(handedOver)
    registerOrderDeliveryStep(handedOver)

    emitEventStep({
      eventName: OrderWorkflowEvents.PLACED,
      data: { id: order.id },
    })
    announceStockStep({ shop_id: input.shop_id, order_id: order.id, taken })
    return new WorkflowResponse(order)
  }
)

/** Medusa refuses to cancel what was delivered or completed, so open it first. */
const reopenSaleStep = createStep(
  "reopen-in-store-sale",
  async (
    input: { order_id: string; fulfillment_id: string },
    { container }
  ) => {
    const orders = container.resolve(Modules.ORDER)
    const fulfillments = container.resolve(Modules.FULFILLMENT)
    const [order, fulfillment] = await Promise.all([
      orders.retrieveOrder(input.order_id, { select: ["id", "status"] }),
      fulfillments.retrieveFulfillment(input.fulfillment_id),
    ])
    const undo = {
      ...input,
      status: order.status as OrderStatus,
      delivered_at: fulfillment.delivered_at,
    }
    await orders.updateOrders(input.order_id, { status: OrderStatus.PENDING })
    await fulfillments.updateFulfillment(input.fulfillment_id, {
      delivered_at: null,
    })
    await fulfillments.cancelFulfillment(input.fulfillment_id)
    return new StepResponse(null, undo)
  },
  async (undo, { container }) => {
    if (!undo) {
      return
    }
    // The service's own update takes fewer fields than the table has.
    await container
      .resolve(ContainerRegistrationKeys.PG_CONNECTION)("fulfillment")
      .where({ id: undo.fulfillment_id })
      .update({ delivered_at: undo.delivered_at, canceled_at: null })
    await container
      .resolve(Modules.ORDER)
      .updateOrders(undo.order_id, { status: undo.status })
  }
)

export type UndoInput = {
  order_id: string
  fulfillment_id: string
  shop_id: string
  items: { id: string; quantity: number }[]
  taken: StockTaken[]
  canceled_by: string
}

/** Puts back exactly what the sale took, gives the money back, cancels. */
export const undoInStoreSaleWorkflow = createWorkflow(
  "undo-in-store-sale",
  (input: UndoInput) => {
    reopenSaleStep(input)
    cancelOrderFulfillmentStep(
      transform({ input }, ({ input }) => ({
        order_id: input.order_id,
        reference: Modules.FULFILLMENT,
        reference_id: input.fulfillment_id,
        items: input.items,
      }))
    )
    adjustInventoryLevelsStep(
      transform({ input }, ({ input }) =>
        input.taken.map((t) => ({
          inventory_item_id: t.inventory_item_id,
          location_id: input.shop_id,
          adjustment: t.quantity,
        }))
      )
    )
    cancelOrderWorkflow.runAsStep({
      input: { order_id: input.order_id, canceled_by: input.canceled_by },
    })
    announceStockStep(input)
    return new WorkflowResponse(input.order_id)
  }
)
