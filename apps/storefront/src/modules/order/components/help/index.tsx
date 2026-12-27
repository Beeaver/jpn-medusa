import { getSiteContent } from "@lib/site-content"

/** Ways to reach the shop. WhatsApp opens with the order's number filled in. */
export default function Help({
  channel,
  orderNumber,
}: {
  channel: string
  orderNumber: number
}) {
  const { phone, whatsapp } = getSiteContent(channel)
  if (!phone && !whatsapp) return null

  const text = encodeURIComponent(
    `Hello, I have a question about order #${orderNumber}.`
  )
  const link = "inline-block py-1 underline underline-offset-4"

  return (
    <section className="text-sm">
      <h2 className="text-base font-semibold">Need help?</h2>
      <ul className="mt-1">
        {whatsapp && (
          <li>
            <a
              href={`${whatsapp}?text=${text}`}
              target="_blank"
              rel="noreferrer"
              className={link}
            >
              Message us on WhatsApp
            </a>
          </li>
        )}
        {phone && (
          <li>
            <a href={`tel:${phone.replace(/\s/g, "")}`} className={link}>
              Call {phone}
            </a>
          </li>
        )}
      </ul>
    </section>
  )
}
