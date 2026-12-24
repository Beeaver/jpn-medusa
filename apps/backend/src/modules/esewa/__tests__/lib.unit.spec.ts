import {
  buildFormFields,
  decodeCallbackData,
  ESEWA_TEST_SECRET_KEY,
  formatAmount,
  mapStatus,
  resolveOptions,
  sign,
  SIGNED_FIELD_NAMES,
  verifySignature,
} from "../lib"

describe("eSewa lib", () => {
  it("matches the signature example in eSewa's ePay v2 guide", () => {
    expect(
      sign(
        {
          total_amount: "110",
          transaction_uuid: "241028",
          product_code: "EPAYTEST",
        },
        SIGNED_FIELD_NAMES,
        ESEWA_TEST_SECRET_KEY
      )
    ).toBe("i94zsd3oXF6ZsSr/kGqT4sSzYQzjj1W/waxjWyRwaME=")
  })

  it("formats NPR amounts as plain decimals", () => {
    expect(formatAmount(2150)).toBe("2150")
    expect(formatAmount("2150.50")).toBe("2150.5")
    expect(formatAmount({ numeric: 150 })).toBe("150")
    expect(() => formatAmount(0)).toThrow()
  })

  it("builds a signed form with return URLs for the cart", () => {
    const options = resolveOptions({ storefrontUrl: "https://beta.example.com/" })
    const fields = buildFormFields({
      totalAmount: "2150",
      transactionUuid: "jpn-1-abc",
      cartId: "cart_123",
      channel: "main",
      options,
    })

    expect(fields.success_url).toBe(
      "https://beta.example.com/api/esewa/success/cart_123/main"
    )
    expect(fields.failure_url).toBe(
      "https://beta.example.com/api/esewa/failure/cart_123/main"
    )
    expect(fields.product_code).toBe("EPAYTEST")
    expect(verifySignature(fields, options.secretKey)).toBe(true)
  })

  it("verifies eSewa's base64 callback and rejects tampering", () => {
    const payload: Record<string, string> = {
      transaction_code: "000AWEO",
      status: "COMPLETE",
      total_amount: "1000.0",
      transaction_uuid: "250610-162413",
      product_code: "EPAYTEST",
      signed_field_names:
        "transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names",
    }
    payload.signature = sign(
      payload,
      payload.signed_field_names,
      ESEWA_TEST_SECRET_KEY
    )
    const encoded = Buffer.from(JSON.stringify(payload)).toString("base64")
    const decoded = decodeCallbackData(encoded)

    expect(verifySignature(decoded, ESEWA_TEST_SECRET_KEY)).toBe(true)
    expect(
      verifySignature({ ...decoded, total_amount: "1.0" }, ESEWA_TEST_SECRET_KEY)
    ).toBe(false)
  })

  it("requires real credentials in live mode", () => {
    expect(() => resolveOptions({ environment: "live" })).toThrow()
  })

  it("maps eSewa statuses to Medusa session statuses", () => {
    expect(mapStatus("COMPLETE")).toBe("captured")
    expect(mapStatus("PENDING")).toBe("pending")
    expect(mapStatus("NOT_FOUND")).toBe("error")
    expect(mapStatus("CANCELED")).toBe("canceled")
  })
})
