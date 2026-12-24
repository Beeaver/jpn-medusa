/** Contact details per channel, as shown on the Saleor storefront. */
type SiteContent = {
  phone?: string
  whatsapp?: string
  locations: string[]
  socials: { label: string; url: string }[]
  /** Delivery and payment facts shown under "Add to bag". */
  trust: { id: string; text: string }[]
}

const SOCIALS = [
  { label: "Facebook", url: "https://www.facebook.com/jerseypasalnepal" },
  {
    label: "Instagram",
    url: "https://www.instagram.com/jerseypasalnepal_store/",
  },
  { label: "YouTube", url: "https://www.youtube.com/@jerseypasalnepal" },
]

const CONTENT: Record<string, SiteContent> = {
  main: {
    phone: "+977 015321423",
    whatsapp: "https://wa.me/9779845118514",
    locations: ["Newroad Complex, Newroad, Kathmandu", "Pokhara 4, Gairapatan"],
    socials: SOCIALS,
    trust: [
      { id: "delivery", text: "Delivery inside and outside Kathmandu Valley" },
      { id: "pickup", text: "Free pickup at Newroad and Pokhara" },
      { id: "payment", text: "Pay with eSewa or cash on delivery" },
    ],
  },
}

/** Channels without their own entry show no local phone number, address or delivery claims. */
export function getSiteContent(
  channel: string | string[] | undefined
): SiteContent {
  const slug = Array.isArray(channel) ? channel[0] : channel
  return CONTENT[slug ?? ""] ?? { locations: [], socials: SOCIALS, trust: [] }
}
