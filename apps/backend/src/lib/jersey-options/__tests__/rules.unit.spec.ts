import {
  checkSizeGuide,
  coversSizes,
  PersonalisedItemInput,
  SizeGuideInput,
} from "../rules"

const item = (over = {}) => ({
  cart_id: "cart",
  variant_id: "m",
  quantity: 1,
  name: "ASHA",
  number: "07",
  ...over,
})

describe("a name and number", () => {
  it.each([
    { name: "Asha Rai" },
    { name: "बिना थापा" },
    { name: "K.C." },
    // More than 12 characters, but not more than 12 letters.
    { name: "कृष्णप्रसाद ज्ञवाली" },
    // With an invisible joiner.
    { name: "गर्\u200dयो" },
    { name: "" },
    { number: "" },
    { number: "0" },
  ])("prints %j", (over) => {
    expect(PersonalisedItemInput.parse(item(over))).toEqual(item(over))
  })

  it.each([
    { name: "A name too long" },
    { name: "<b>" },
    { number: "100" },
    { number: "-1" },
    { charge: 0 },
  ])("refuses %j", (over) => {
    expect(PersonalisedItemInput.safeParse(item(over)).success).toBe(false)
  })
})

describe("size guides", () => {
  const guide = (rows: SizeGuideInput["rows"]): SizeGuideInput => ({
    name: "Adults",
    measurements: [
      { label: "Chest", help: "" },
      { label: "Length", help: "" },
    ],
    rows,
    note: null,
    is_default: false,
  })

  it("takes a full table only", () => {
    const check = (...rows: SizeGuideInput["rows"]) => () =>
      checkSizeGuide(guide(rows))
    expect(check({ size: "M", values: ["10-12", "70"] })).not.toThrow()
    expect(check({ size: "M", values: ["10-12", ""] })).toThrow("Size M")
    expect(check({ size: "M", values: ["10-12"] })).toThrow("Size M")
    expect(
      check(
        { size: "M", values: ["1", "2"] },
        { size: "m", values: ["1", "2"] }
      )
    ).toThrow("twice")
  })

  it("applies to products that come in its sizes", () => {
    const adults = guide([{ size: "M", values: ["1", "2"] }])
    expect(coversSizes(adults, ["S", " m "])).toBe(true)
    expect(coversSizes(adults, ["One size"])).toBe(false)
  })
})
