import {
  findSendLimit,
  hashSecret,
  isSameHash,
  newCode,
  normalizeCode,
  parseLinkToken,
  toLinkToken,
  toNextPath,
} from "../rules"

const now = new Date("2026-12-26T12:00:00Z")
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000)

describe("sign-in emails", () => {
  it("limits emails per address", () => {
    expect(findSendLimit([], now)).toBeUndefined()
    expect(findSendLimit([ago(5)], now)).toMatch(/just sent/)
    expect(findSendLimit([ago(60)], now)).toBeUndefined()
    expect(findSendLimit(Array(6).fill(ago(600)), now)).toMatch(/Too many/)
    expect(findSendLimit(Array(14).fill(ago(7200)), now)).toBeUndefined()
    expect(findSendLimit(Array(15).fill(ago(7200)), now)).toMatch(/Too many/)
  })

  it("only continues to pages of the store", () => {
    expect(toNextPath("/checkout")).toBe("/checkout")
    expect(toNextPath("/account/orders")).toBe("/account/orders")
    expect(toNextPath("/account/orders?team=team_1")).toBe("/account/orders?team=team_1")
    for (const bad of [undefined, "", "//evil.example", "https://evil.example", "/a/../b", "/\\evil", "?a=1", "/a?b=//evil"]) {
      expect(toNextPath(bad)).toBe("/account")
    }
  })

  it("ties a code to its own request", () => {
    const hash = hashSecret("signin_1", "123456", "key")
    expect(isSameHash(hash, hashSecret("signin_1", "123456", "key"))).toBe(true)
    expect(isSameHash(hash, hashSecret("signin_2", "123456", "key"))).toBe(false)
    expect(isSameHash(hash, hashSecret("signin_1", "123457", "key"))).toBe(false)
  })

  it("reads codes and links as people paste them", () => {
    expect(newCode()).toMatch(/^\d{6}$/)
    expect(normalizeCode(" 123 456\n")).toBe("123456")
    expect(parseLinkToken(toLinkToken("signin_1", "abc-_"))).toEqual({
      requestId: "signin_1",
      secret: "abc-_",
    })
    expect(parseLinkToken("signin_1")).toBeUndefined()
    expect(parseLinkToken("a.b.c")).toBeUndefined()
  })
})
