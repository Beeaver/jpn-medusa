import { getSiteContent } from "@lib/site-content"
import { Metadata } from "next"
import { ReactNode } from "react"

export const metadata: Metadata = {
  title: "Contact us | Jersey Pasal Nepal",
  description:
    "Call, message or visit Jersey Pasal Nepal in Kathmandu and Pokhara.",
}

const ExternalLink = ({
  href,
  children,
}: {
  href: string
  children: ReactNode
}) => (
  <a
    href={href}
    target={href.startsWith("http") ? "_blank" : undefined}
    rel="noreferrer"
    className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4 transition-colors hover:text-primary"
  >
    {children}
  </a>
)

const Section = ({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) => (
  <section className="border border-border p-6 text-sm text-muted-foreground">
    <h2 className="mb-2 text-lg font-semibold text-foreground">{title}</h2>
    {children}
  </section>
)

export default async function ContactPage(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params
  const { email, hours, locations, phone, socials, whatsapp } =
    getSiteContent(countryCode)

  return (
    <div className="content-container py-8">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight text-foreground">
        Contact us
      </h1>
      <div className="grid gap-3 small:grid-cols-2">
        {(phone || whatsapp || email) && (
          <Section title="Call or write">
            <ul>
              {phone && (
                <li>
                  <ExternalLink href={`tel:${phone.replace(/\s/g, "")}`}>
                    {phone}
                  </ExternalLink>
                </li>
              )}
              {whatsapp && (
                <li>
                  <ExternalLink href={whatsapp}>
                    Message us on WhatsApp
                  </ExternalLink>
                </li>
              )}
              {email && (
                <li>
                  <ExternalLink href={`mailto:${email}`}>{email}</ExternalLink>
                </li>
              )}
            </ul>
          </Section>
        )}
        {hours.length > 0 && (
          <Section title="Opening hours">
            {hours.map((line) => (
              <p key={line} className="py-1.5">
                {line}
              </p>
            ))}
          </Section>
        )}
        {locations.map(({ name, address, mapUrl }) => (
          <Section key={name} title={`${name} shop`}>
            <p>{address}</p>
            <ExternalLink href={mapUrl}>Get directions</ExternalLink>
          </Section>
        ))}
        <Section title="Follow us">
          <ul className="flex flex-wrap gap-x-6">
            {socials.map(({ label, url }) => (
              <li key={url}>
                <ExternalLink href={url}>{label}</ExternalLink>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  )
}
