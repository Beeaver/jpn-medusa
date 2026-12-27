export const isEsewa = (providerId?: string) => {
  return providerId?.startsWith("pp_esewa")
}

export const isManual = (providerId?: string) => {
  return providerId?.startsWith("pp_system_default")
}

// Add currencies that don't need to be divided by 100
export const noDivisionCurrencies = [
  "krw",
  "jpy",
  "vnd",
  "clp",
  "pyg",
  "xaf",
  "xof",
  "bif",
  "djf",
  "gnf",
  "kmf",
  "mga",
  "rwf",
  "xpf",
  "htg",
  "vuv",
  "xag",
  "xdr",
  "xau",
]

/** Tags that the Saleor import adds for each collection of a product. */
export const COLLECTION_TAG_PREFIX = "collection:"

/** Shown when a request got no answer. */
export const OFFLINE_ERROR =
  "We couldn't reach the store. Check your connection and try again."
