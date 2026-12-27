/** Digits as customers write them, from any country: "+977 980-0000000". */
export function isPhone(value: unknown): boolean {
  return (
    typeof value === "string" &&
    /^\+?\d{7,15}$/.test(value.replace(/[\s().-]/g, ""))
  )
}
