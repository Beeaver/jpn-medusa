/** How imported orders were paid. The admin shows the key, such as "Cash (SALEOR)". */
export const PAYMENT_METHODS = {
  cash: "Cash",
  phonepay: "PhonePay",
  "cash-and-phonepay": "Cash and PhonePay",
  bank: "Bank",
  esewa: "eSewa",
  mixed: "Several methods",
  "not-recorded": "Not recorded",
} as const

export type PaymentMethod = keyof typeof PAYMENT_METHODS

export const providerIdOf = (method: PaymentMethod) => `pp_${method}_saleor`

const SPELLINGS: [PaymentMethod, RegExp][] = [
  // "case" is how some staff typed it.
  ["cash", /\b(cash|case)\b/],
  ["phonepay", /\b(ph|f)one\s*-?\s*pay\b|\bfp\b/],
  ["bank", /\bbank\b/],
  ["esewa", /\be\s*-?\s*sewa\b/],
]

/**
 * Staff typed the method of most payments into a free text field, as
 * "phonepay+ cash" or "Phone pay". The first text that names one wins.
 */
export function readPaymentMethod(...texts: (string | null | undefined)[]): PaymentMethod {
  for (const text of texts) {
    const found = SPELLINGS.filter(([, spelling]) => spelling.test((text ?? "").toLowerCase())).map(
      ([method]) => method
    )
    if (found.length === 1) {
      return found[0]
    }
    if (found.length) {
      return found.join() === "cash,phonepay" ? "cash-and-phonepay" : "mixed"
    }
  }
  return "not-recorded"
}
