import { getMainMenu } from "@lib/data/menu"
import { APP_LINKS, getSiteContent, TAGLINE } from "@lib/site-content"
import { localizedPath } from "@lib/util/localized-path"
import { Footer11 } from "@xsite/ui-footer11"

/** Site footer, from the xsite Sports package. */
export default async function Footer({ channel }: { channel: string }) {
  const { email, hours, locations, paymentMethods, phone, socials, whatsapp } =
    getSiteContent(channel)
  const menu = await getMainMenu(channel).catch(() => [])

  const link = (label: string, path: string) => ({
    id: path,
    label,
    href: localizedPath(channel, path),
  })

  return (
    <Footer11
      apps={{
        title: "Get the Jersey Pasal Nepal app",
        description: "Shop from your phone, on iPhone and Android.",
        links: APP_LINKS,
      }}
      brand={{
        text: "JERSEY PASAL NEPAL",
        description: TAGLINE,
        email,
        phone,
        phoneHref: phone && `tel:${phone.replace(/\s/g, "")}`,
      }}
      locations={locations.map(({ name, address, mapUrl }) => ({
        id: name,
        name,
        address,
        hours: hours.join(". "),
        mapHref: mapUrl,
      }))}
      socials={[
        ...socials.map(({ platform, label, url }) => ({
          id: platform,
          platform,
          label,
          href: url,
        })),
        ...(whatsapp
          ? [
              {
                id: "whatsapp",
                platform: "whatsapp" as const,
                label: "WhatsApp",
                href: whatsapp,
              },
            ]
          : []),
      ]}
      columns={[
        {
          id: "shop",
          title: "Shop",
          links: menu.map(({ title, path }) => link(title, path)),
        },
        {
          id: "help",
          title: "Help",
          links: [
            link("Contact & shops", "/contact"),
            link("My account", "/account"),
            link("My bag", "/cart"),
          ],
        },
      ]}
      legal={`© ${new Date().getFullYear()} Jersey Pasal Nepal. All rights reserved.`}
      paymentMethods={paymentMethods}
    />
  )
}
