import { endOf, shiftPeriod, startOf } from "../shared"

describe("report periods", () => {
  it("starts weeks on Sunday", () => {
    // 27 December 2026 is a Sunday.
    expect(startOf("week", "2026-12-27")).toBe("2026-12-27")
    expect(startOf("week", "2026-12-26")).toBe("2026-12-20")
    expect(endOf("week", "2026-12-31")).toBe("2027-01-02")
  })

  it("moves by whole periods, over year ends and short months", () => {
    expect(shiftPeriod("day", "2027-01-01", -1)).toBe("2026-12-31")
    expect(shiftPeriod("week", "2026-12-31", -1)).toBe("2026-12-20")
    expect(shiftPeriod("month", "2027-01-31", 1)).toBe("2027-02-01")
    expect(shiftPeriod("month", "2027-01-31", -11)).toBe("2026-02-01")
    expect(endOf("month", "2028-02-10")).toBe("2028-02-29")
  })
})
