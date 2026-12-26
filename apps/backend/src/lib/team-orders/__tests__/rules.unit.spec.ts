import { z } from "@medusajs/framework/zod"
import {
  checkPlayers,
  countFilled,
  countSizes,
  NO_PRICING,
  parse,
  PlayersInput,
  TeamPlayer,
  teamUnitPrice,
} from "../rules"

const player = (over: Partial<TeamPlayer> = {}): TeamPlayer => ({
  product_id: "home",
  variant_id: "home-m",
  name: "ASHA",
  number: "7",
  quantity: 1,
  ...over,
})

const Body = z.object({ players: PlayersInput })
const parsePlayers = (...players: unknown[]) => parse(Body, { players }).players

describe("player details", () => {
  it.each(["Asha", "बिना थापा", "O'Neil", "K.C.", ""])("prints %j", (name) => {
    expect(parsePlayers(player({ name }))[0].name).toBe(name)
  })

  it("keeps a leading zero", () => {
    expect(parsePlayers(player({ number: "07" }))[0].number).toBe("07")
  })

  it.each([
    [{ name: "=SUM(A1)" }, "name"],
    [{ name: "A".repeat(21) }, "name"],
    [{ name: "two\nlines" }, "name"],
    [{ number: "1234" }, "number"],
    [{ number: "-1" }, "number"],
    [{ quantity: 0 }, "quantity"],
    [{ variant_id: "" }, "size"],
  ])("refuses %j", (over, field) => {
    expect(() => parsePlayers(player(), player(over))).toThrow(
      `Player 2: check the ${field}`
    )
  })

  it("counts jerseys with a size and a name or number", () => {
    expect(
      countFilled([
        player({ quantity: 2 }),
        player({ name: "" }),
        player({ name: "", number: "" }),
        player({ variant_id: null }),
      ])
    ).toBe(3)
  })

  it("adds up sizes", () => {
    const sizes = countSizes([
      player({ quantity: 2 }),
      player({ variant_id: "home-l" }),
      player(),
      player({ variant_id: null }),
    ])
    expect([...sizes].map(([id, s]) => [id, s.quantity])).toEqual([
      ["home-m", 3],
      ["home-l", 1],
    ])
  })
})

describe("checkPlayers", () => {
  const jerseys = [{ product_id: "home", title: "Home", quantity: 2 }]
  const sizes = new Map([["home", new Set(["home-m"])]])
  const check = (players: TeamPlayer[], complete: boolean) => () =>
    checkPlayers(players, jerseys, sizes, complete)

  it("lets a list be saved before it is finished, but not sent", () => {
    const part = [player({ variant_id: null, name: "" })]
    expect(check(part, false)).not.toThrow()
    expect(check(part, true)).toThrow("Player 1: add a size")
    expect(check([player()], true)).toThrow("2 ordered, but the list has 1")
    expect(check([player({ quantity: 2 })], true)).not.toThrow()
  })

  it("refuses more jerseys than ordered, and other products", () => {
    expect(check([player({ quantity: 3 })], false)).toThrow("list has 3")
    expect(check([player({ product_id: "other" })], false)).toThrow(
      "not in the order"
    )
    expect(check([player({ variant_id: "other-m" })], false)).toThrow(
      "does not exist"
    )
  })
})

describe("teamUnitPrice", () => {
  const pricing = {
    min_quantity: null,
    printing_charge: 150,
    discount_percent: 10,
    discount_from: 5,
  }

  it("changes nothing until the shop sets a price", () => {
    expect(teamUnitPrice(1299.5, 100, NO_PRICING)).toBe(1299.5)
  })

  it("takes the discount off the jersey, then adds the printing", () => {
    expect(teamUnitPrice(1000, 4, pricing)).toBe(1150)
    expect(teamUnitPrice(1000, 5, pricing)).toBe(1050)
    expect(teamUnitPrice(999, 5, pricing)).toBe(1049.1)
  })
})
