import { toast, usePrompt } from "@medusajs/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
  Payment,
  PAYMENT_METHODS,
} from "../../lib/in-store-sales/shared"
import { adminFetch } from "./staff-access"

export const money = (amount: number) =>
  `NPR ${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`

export const describePayments = (payments: Payment[]) =>
  payments.length === 1
    ? PAYMENT_METHODS[payments[0].method]
    : payments
        .map((p) => `${PAYMENT_METHODS[p.method]} ${money(p.amount)}`)
        .join(" + ")

/** Stock, the day's sales and Medusa's own order pages are out of date now. */
export const useRefreshAfterSale = () => {
  const client = useQueryClient()
  return () => {
    for (const key of ["in-store-sales", "orders", "inventory_items"]) {
      client.invalidateQueries({ queryKey: [key] })
    }
  }
}

export const useUndoSale = (onUndone?: () => void) => {
  const prompt = usePrompt()
  const refresh = useRefreshAfterSale()
  const undo = useMutation({
    mutationFn: (sale: { order_id: string; display_id: number }) =>
      adminFetch(`in-store-sales/${sale.order_id}/undo`, {}),
    onSuccess: (_, sale) => {
      toast.success(`Sale #${sale.display_id} undone`, {
        description: "The stock is back and the order is cancelled.",
      })
      onUndone?.()
    },
    onError: (error) => toast.error("Not undone", { description: error.message }),
    onSettled: refresh,
  })
  return {
    isPending: undo.isPending,
    ask: async (sale: { order_id: string; display_id: number; total: number }) => {
      const sure = await prompt({
        title: `Undo sale #${sale.display_id}?`,
        description: `The items go back into stock and the order is cancelled. Give ${money(
          sale.total
        )} back to the customer yourself.`,
        confirmText: "Undo sale",
        cancelText: "Keep it",
      })
      if (sure) {
        undo.mutate(sale)
      }
    },
  }
}
