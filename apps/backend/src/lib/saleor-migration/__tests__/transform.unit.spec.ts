import {
  assignSkus,
  buildPrices,
  cleanSku,
  fingerprint,
  isListed,
  mediaUrl,
  orderStatus,
  richTextToPlain,
  sizeValues,
} from "../transform"

describe("richTextToPlain", () => {
  it("turns EditorJS blocks into plain text", () => {
    expect(
      richTextToPlain({
        blocks: [
          { type: "header", data: { text: "Fit &amp; <b>care</b>" } },
          { type: "list", data: { items: ["Wash cold", { content: "Dry", items: ["In shade"] }] } },
          { type: "paragraph", data: { text: "" } },
        ],
      })
    ).toBe("Fit & care\n\n• Wash cold\n• Dry\n  • In shade")
  })

  it("accepts strings and empty values", () => {
    expect(richTextToPlain("<p>Plain</p>")).toBe("Plain")
    expect(richTextToPlain(null)).toBe("")
    expect(richTextToPlain({})).toBe("")
  })
})

describe("SKUs and sizes", () => {
  it("cleans SKUs and keeps them unique", () => {
    expect(cleanSku(" arg  full 1 ")).toBe("ARG-FULL-1")
    expect(cleanSku("--")).toBeUndefined()
    const { skus, duplicates } = assignSkus([
      { id: "1", sku: "arg 1" },
      { id: "2", sku: "ARG-1" },
      { id: "3", sku: null },
      { id: "4", sku: "arg 1 2" },
    ])
    expect([...skus.values()]).toEqual(["ARG-1", "ARG-1-2", undefined, "ARG-1-2-2"])
    expect(duplicates).toBe(2)
  })

  it("names every size, once", () => {
    const names = (list: (string | null)[]) => [
      ...sizeValues(list.map((name, i) => ({ id: String(i), name }))).sizes.values(),
    ]
    expect(names([""])).toEqual(["One size"])
    expect(names(["M", " m ", null])).toEqual(["M", "m (2)", "Option 3"])
  })
})

describe("buildPrices", () => {
  const main = { slug: "main", currency: "npr", regionId: "np" }
  const pokhara = { slug: "pokhara", currency: "npr", regionId: "np" }
  const other = { slug: "other", currency: "npr", regionId: "in" }

  it("uses the first channel's price, and reports a clash in the same region", () => {
    expect(
      buildPrices(
        [
          { channel: "main", amount: 1500 },
          { channel: "pokhara", amount: 1600 },
        ],
        [main, pokhara]
      )
    ).toEqual({ prices: [{ amount: 1500, currency_code: "npr" }], conflicts: ["pokhara"] })
  })

  it("gives another region its own price", () => {
    expect(
      buildPrices(
        [
          { channel: "main", amount: 1500 },
          { channel: "other", amount: 1700 },
        ],
        [main, other]
      ).prices
    ).toEqual([
      { amount: 1500, currency_code: "npr" },
      { amount: 1700, currency_code: "npr", rules: { region_id: "in" } },
    ])
  })

  it("leaves out channels without a price", () => {
    expect(buildPrices([{ channel: "main", amount: null }], [main])).toEqual({
      prices: [],
      conflicts: [],
    })
  })
})

it("respects publication dates", () => {
  const now = new Date("2026-12-24")
  expect(isListed({ isPublished: true, publishedAt: null }, now)).toBe(true)
  expect(isListed({ isPublished: true, publishedAt: "2027-01-01" }, now)).toBe(false)
  expect(isListed({ isPublished: false, publishedAt: "2026-01-01" }, now)).toBe(false)
})

it("maps order statuses", () => {
  expect(["unfulfilled", "fulfilled", "canceled", "partially fulfilled"].map(orderStatus)).toEqual([
    "pending",
    "completed",
    "canceled",
    "pending",
  ])
})

it("escapes image paths", () => {
  expect(mediaUrl("https://cdn.test/media/", "products/arg front#1.png")).toBe(
    "https://cdn.test/media/products/arg%20front%231.png"
  )
})

it("fingerprints by value, not key order", () => {
  expect(fingerprint({ a: 1, b: [{ c: 2, d: 3 }] })).toBe(fingerprint({ b: [{ d: 3, c: 2 }], a: 1 }))
  expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: 2 }))
})
