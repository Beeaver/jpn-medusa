import { isDjangoHash, verifyDjangoPassword } from "../django-password"

// Made with Python's hashlib.pbkdf2_hmac, which Django uses.
const HASH = "pbkdf2_sha256$600000$Zk3salt9$bWiuUFRlBjCs+6ufR2WUuhbW1gfyxM9mvWeq2n6llu0="

describe("Django password hashes", () => {
  it("accepts the right password only", async () => {
    expect(await verifyDjangoPassword("jersey-2026 ✓", HASH)).toBe(true)
    expect(await verifyDjangoPassword("jersey-2026", HASH)).toBe(false)
  })

  it("rejects anything that is not a usable hash", async () => {
    for (const value of [
      "!unusable",
      "",
      null,
      "argon2$argon2id$v=19$m=1,t=1,p=1$a$b",
      "pbkdf2_sha256$0$salt$aGFzaA==",
      "pbkdf2_sha256$99999999$salt$aGFzaA==",
      "pbkdf2_sha256$1000$salt$",
    ]) {
      expect(isDjangoHash(value)).toBe(false)
    }
    expect(await verifyDjangoPassword("x", "!unusable")).toBe(false)
  })
})
