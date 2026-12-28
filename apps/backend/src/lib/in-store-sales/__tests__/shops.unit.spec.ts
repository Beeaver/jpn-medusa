import { dayInNepal, methodOf, providerIdOf } from "../shared"
import { channelOfShop } from "../shops"

const channel = (id: string, locations: number) => ({ id, name: id, locations })

describe("channelOfShop", () => {
  const web = channel("web", 2)

  it("prefers the shop's own channel over the website's", () => {
    expect(channelOfShop([web, channel("pokhara", 1)], "web")?.id).toBe("pokhara")
    expect(channelOfShop([web], "web")).toBe(web)
  })

  it("uses the default channel when nothing sets them apart", () => {
    expect(channelOfShop([channel("a", 2), web], "web")).toBe(web)
    expect(channelOfShop([])).toBeUndefined()
  })
})

it("starts the day at midnight in Nepal", () => {
  expect(dayInNepal(new Date("2026-12-28T18:14:59Z"))).toBe("2026-12-28")
  expect(dayInNepal(new Date("2026-12-28T18:15:00Z"))).toBe("2026-12-29")
})

it("finds the method of its own payments only", () => {
  expect(methodOf(providerIdOf("phonepay"))).toBe("phonepay")
  expect(methodOf("pp_cash_saleor")).toBeUndefined()
})
