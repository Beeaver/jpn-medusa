import {
  CHANNELS,
  ChannelConfig,
  publishableKeyFromEnv,
  REGIONS,
  STOCK_LOCATIONS,
  validateTopology,
} from "../config"

const main = CHANNELS[0]

describe("channel topology", () => {
  it("the shipped config is valid and keeps the Saleor slug main as default", () => {
    expect(() => validateTopology()).not.toThrow()
    expect(CHANNELS.find((c) => c.isDefault)?.handle).toBe("main")
  })

  it("rejects a channel pointing at an unknown region or stock location", () => {
    const bad: ChannelConfig = { ...main, handle: "x", isDefault: false, region: "nope" }
    expect(() => validateTopology([...CHANNELS, bad])).toThrow(/unknown region/)
    const bad2: ChannelConfig = { ...main, handle: "y", isDefault: false, stockLocations: ["nope"] }
    expect(() => validateTopology([...CHANNELS, bad2])).toThrow(/unknown stock location/)
  })

  it("rejects duplicate handles, two defaults and shared countries", () => {
    expect(() => validateTopology([...CHANNELS, { ...main }])).toThrow()
    expect(() =>
      validateTopology(CHANNELS, [...REGIONS, { ...REGIONS[0], key: "np2", name: "Nepal 2" }], STOCK_LOCATIONS)
    ).toThrow(/more than one region/)
  })

  it("reads per-channel publishable keys from the environment", () => {
    expect(publishableKeyFromEnv(main, { MEDUSA_PUBLISHABLE_KEY: "pk_a" })).toBe("pk_a")
    expect(
      publishableKeyFromEnv(main, { MEDUSA_PUBLISHABLE_KEY: "pk_a", MEDUSA_PUBLISHABLE_KEY_MAIN: "pk_b" })
    ).toBe("pk_b")
    const app: ChannelConfig = { ...main, handle: "mobile-app", isDefault: false }
    expect(publishableKeyFromEnv(app, { MEDUSA_PUBLISHABLE_KEY: "pk_a" })).toBeUndefined()
    expect(publishableKeyFromEnv(app, { MEDUSA_PUBLISHABLE_KEY_MOBILE_APP: "pk_c" })).toBe("pk_c")
  })
})
