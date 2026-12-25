type SiteContent = {
  phone?: string
  whatsapp?: string
  email?: string
  hours: string[]
  locations: { name: string; address: string; mapUrl: string }[]
  socials: {
    platform: "facebook" | "instagram" | "youtube" | "tiktok"
    label: string
    url: string
  }[]
  /** Delivery and payment facts shown under "Add to bag". */
  trust: { id: string; text: string }[]
  paymentMethods: string[]
}

export const TAGLINE =
  "Your ultimate destination for premium sports jerseys and apparels."

export const APP_LINKS = [
  {
    id: "ios",
    store: "app-store" as const,
    href: "https://apps.apple.com/us/app/jersey-pasal-nepal/id6745792783",
  },
  {
    id: "android",
    store: "google-play" as const,
    href: "https://play.google.com/store/apps/details?id=com.beeaver.jerseypasalmobileapplication",
  },
]

const SOCIALS: SiteContent["socials"] = [
  {
    platform: "facebook",
    label: "Facebook",
    url: "https://www.facebook.com/jerseypasalnepal",
  },
  {
    platform: "instagram",
    label: "Instagram",
    url: "https://www.instagram.com/jerseypasalnepal_store/",
  },
  {
    platform: "youtube",
    label: "YouTube",
    url: "https://www.youtube.com/@jerseypasalnepal",
  },
  {
    platform: "tiktok",
    label: "TikTok",
    url: "https://www.tiktok.com/@jerseypasalnepal",
  },
]

/** Contact details per channel, as shown on the Saleor storefront. */
const CONTENT: Record<string, SiteContent> = {
  main: {
    phone: "+977 015321423",
    whatsapp: "https://wa.me/9779845118514",
    email: "thejerseypasal@gmail.com",
    hours: [
      "Sunday to Friday, 10:00 AM to 7:30 PM",
      "Saturday, 11:00 AM to 7:30 PM",
    ],
    locations: [
      {
        name: "Kathmandu",
        address: "Newroad Complex, Newroad, Kathmandu",
        mapUrl:
          "https://www.google.com/maps/dir/?api=1&destination=27.7032777,85.3117261",
      },
      {
        name: "Pokhara",
        address: "Pokhara 4, Gairapatan",
        mapUrl:
          "https://www.google.com/maps/dir/?api=1&destination=28.2265803,83.9878038",
      },
    ],
    socials: SOCIALS,
    trust: [
      { id: "delivery", text: "Delivery inside and outside Kathmandu Valley" },
      { id: "pickup", text: "Free pickup at Newroad and Pokhara" },
      { id: "payment", text: "Pay with eSewa or cash on delivery" },
    ],
    paymentMethods: ["eSewa", "Cash on delivery"],
  },
}

/** Channels without their own entry show no local phone number, address or delivery claims. */
export function getSiteContent(
  channel: string | string[] | undefined
): SiteContent {
  const slug = Array.isArray(channel) ? channel[0] : channel
  return (
    CONTENT[slug ?? ""] ?? {
      hours: [],
      locations: [],
      socials: SOCIALS,
      trust: [],
      paymentMethods: [],
    }
  )
}
