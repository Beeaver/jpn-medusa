import EsewaProviderService from "../service"
import { findPaidTransaction, resolveOptions, sessionTransactions } from "../lib"

const options = resolveOptions({ storefrontUrl: "https://beta.example.test" })
const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() } as any

/** Fake eSewa status API: uuid -> status ("throw" simulates a failed call). */
function fakeFetch(statuses: Record<string, string>) {
  return (async (url: string) => {
    const uuid = new URL(url).searchParams.get("transaction_uuid") as string
    const status = statuses[uuid] ?? "NOT_FOUND"
    if (status === "throw") {
      throw new Error("network down")
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ status, transaction_uuid: uuid, ref_id: "R1" }),
    }
  }) as unknown as typeof fetch
}

const twoTransactions = {
  transaction_uuid: "new",
  total_amount: "2400",
  previous_transactions: [{ transaction_uuid: "old", total_amount: "2150" }],
}

describe("eSewa transactions", () => {
  it("lists the current transaction first, then earlier ones", () => {
    expect(sessionTransactions(twoTransactions).map((t) => t.transaction_uuid)).toEqual([
      "new",
      "old",
    ])
  })

  it("finds the current transaction when it is paid", async () => {
    const found = await findPaidTransaction(
      options,
      twoTransactions,
      fakeFetch({ new: "COMPLETE" })
    )
    expect(found).toMatchObject({ kind: "paid", difference: 0 })
  })

  it("reports an earlier, lower payment as underpaid", async () => {
    const found = await findPaidTransaction(
      options,
      twoTransactions,
      fakeFetch({ new: "NOT_FOUND", old: "COMPLETE" })
    )
    expect(found.kind).toBe("underpaid")
  })

  it("accepts an earlier, higher payment and reports the overpayment", async () => {
    const found = await findPaidTransaction(
      options,
      {
        transaction_uuid: "new",
        total_amount: "2000",
        previous_transactions: [{ transaction_uuid: "old", total_amount: "2150" }],
      },
      fakeFetch({ old: "COMPLETE" })
    )
    expect(found).toMatchObject({ kind: "paid", difference: 150 })
  })

  it("never reads a failed status call for the current transaction as unpaid", async () => {
    await expect(
      findPaidTransaction(options, twoTransactions, fakeFetch({ new: "throw" }))
    ).rejects.toThrow("network down")
  })
})

describe("eSewa session updates", () => {
  const service = new EsewaProviderService({ logger }, { storefrontUrl: "https://beta.example.test" })

  it("keeps the transaction when the amount is unchanged", async () => {
    const first = await service.initiatePayment({
      amount: 2150,
      currency_code: "npr",
      data: { cart_id: "cart_1", channel: "main" },
    } as any)
    const updated = await service.updatePayment({
      amount: 2150,
      currency_code: "npr",
      data: first.data,
    } as any)

    expect(updated.data?.transaction_uuid).toBe(first.data?.transaction_uuid)
    expect(updated.data?.previous_transactions).toEqual([])
  })

  it("starts a new transaction for a new amount and remembers the old one", async () => {
    const first = await service.initiatePayment({
      amount: 2150,
      currency_code: "npr",
      data: { cart_id: "cart_1", channel: "main" },
    } as any)
    const updated = await service.updatePayment({
      amount: 2400,
      currency_code: "npr",
      data: first.data,
    } as any)

    expect(updated.data?.transaction_uuid).not.toBe(first.data?.transaction_uuid)
    expect(updated.data?.previous_transactions).toEqual([
      { transaction_uuid: first.data?.transaction_uuid, total_amount: "2150" },
    ])
    expect((updated.data?.form_fields as any).success_url).toBe(
      "https://beta.example.test/api/esewa/success/cart_1/main"
    )
  })
})
