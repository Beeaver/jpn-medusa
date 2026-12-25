import { cleanRow, droppedColumns, isArchivedTable } from "../clean"

describe("the Saleor archive", () => {
  it("skips sign-ins, queues and open carts", () => {
    const skipped = ["django_session", "auth_permission", "app_apptoken", "webhook_webhook", "core_eventpayload", "checkout_checkout"]
    expect(skipped.filter(isArchivedTable)).toEqual([])
    const kept = ["order_orderevent", "app_app", "account_user", "giftcard_giftcard", "account_customerevent"]
    expect(kept.filter(isArchivedTable)).toEqual(kept)
  })
  it("leaves passwords and keys behind", () => {
    expect(droppedColumns("account_user", ["id", "email", "password", "jwt_token_key", "note", "search_document"])).toEqual(["password", "jwt_token_key", "search_document"])
    expect(droppedColumns("payment_payment", ["token", "psp_reference"])).toEqual([])
    expect(droppedColumns("order_order", ["token", "private_metadata"])).toEqual(["token"])
    expect(droppedColumns("plugins_pluginconfiguration", ["active", "configuration"])).toEqual(["configuration"])
  })
  it("cleans JSON, also when it was saved as text", () => {
    expect(
      cleanRow({ token: "ref", data: { api_key: "x", ok: [{ clientSecret: "x", bank: "NIC" }] }, extra: '{"access_token":"x","a":1}', note: "[unclosed" })
    ).toEqual({ token: "ref", data: { ok: [{ bank: "NIC" }] }, extra: { a: 1 }, note: "[unclosed" })
  })
})
