import { getSiteContent } from "@lib/site-content"
import { Contact3 } from "@xsite/ui-contact3"
import { Metadata } from "next"

export const metadata: Metadata = {
  title: "Contact us | Jersey Pasal Nepal",
  description:
    "Call, message or visit Jersey Pasal Nepal in Kathmandu and Pokhara.",
}

export default async function ContactPage(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params
  const { email, hours, locations, phone, socials, whatsapp } =
    getSiteContent(countryCode)

  return (
    <Contact3
      title="Contact us"
      description="Call, message or visit us. We are happy to help with sizes, orders and deliveries."
      // The shop answers by phone, WhatsApp and email.
      showForm={false}
      facts={[
        ...(phone
          ? [
              {
                id: "phone",
                label: "Phone",
                value: phone,
                href: `tel:${phone.replace(/\s/g, "")}`,
              },
            ]
          : []),
        ...(whatsapp
          ? [
              {
                id: "whatsapp",
                label: "WhatsApp",
                value: "Send us a message",
                href: whatsapp,
              },
            ]
          : []),
        ...(email
          ? [
              {
                id: "email",
                label: "Email",
                value: email,
                href: `mailto:${email}`,
              },
            ]
          : []),
        ...(hours.length
          ? [{ id: "hours", label: "Opening hours", value: hours.join(" · ") }]
          : []),
        ...socials.map(({ platform, label, url }) => ({
          id: platform,
          label,
          value: url.replace(/^https:\/\/www\.|\/$/g, ""),
          href: url,
        })),
      ]}
      locations={locations.map(({ name, address, mapUrl }) => ({
        id: name,
        name: `${name} shop`,
        address,
        mapHref: mapUrl,
      }))}
    />
  )
}
