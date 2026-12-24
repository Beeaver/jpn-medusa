import { pbkdf2, timingSafeEqual } from "crypto"
import { promisify } from "util"

const pbkdf2Async = promisify(pbkdf2)

const DIGESTS: Record<string, string> = {
  pbkdf2_sha256: "sha256",
  pbkdf2_sha1: "sha1",
}

// Django's own defaults are below this. Anything above is not a real hash and
// would only burn CPU at sign-in.
const MAX_ITERATIONS = 5_000_000

type DjangoHash = {
  digest: string
  iterations: number
  salt: string
  hash: Buffer
}

function parse(encoded: string): DjangoHash | undefined {
  const [algorithm, iterations, salt, hash, ...rest] = encoded.split("$")
  const digest = DIGESTS[algorithm]
  const count = Number(iterations)
  if (
    !digest ||
    rest.length ||
    !salt ||
    !hash ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > MAX_ITERATIONS
  ) {
    return undefined
  }
  return { digest, iterations: count, salt, hash: Buffer.from(hash, "base64") }
}

/** True for a Django hash (`pbkdf2_sha256$<iterations>$<salt>$<hash>`) we can check. */
export function isDjangoHash(value: unknown): value is string {
  return typeof value === "string" && parse(value) !== undefined
}

export async function verifyDjangoPassword(
  password: string,
  encoded: string
): Promise<boolean> {
  const parsed = parse(encoded)
  if (!parsed || !parsed.hash.length) {
    return false
  }
  const actual = await pbkdf2Async(
    password,
    parsed.salt,
    parsed.iterations,
    parsed.hash.length,
    parsed.digest
  )
  return timingSafeEqual(actual, parsed.hash)
}
