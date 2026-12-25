import { getMainMenu } from "@lib/data/menu"
import { APPS, getSiteContent, TAGLINE } from "@lib/site-content"
import { localizedPath } from "@lib/util/localized-path"
import { Footer11 } from "@xsite/ui-footer11"

/** Site footer, from the xsite Sports package. */
export default async function Footer({ channel }: { channel: string }) {
  const { email, locations, paymentMethods, phone, socials, whatsapp } =
    getSiteContent(channel)
  const menu = await getMainMenu(channel).catch(() => [])

  const toLinks = (links: { label: string; url: string }[]) =>
    links.map(({ label, url }) => ({ id: url, label, href: url }))

  return (
    <Footer11
      brand={{
        text: "JERSEY PASAL NEPAL",
        description: TAGLINE,
        address: locations.map(({ address }) => address).join(" · "),
        email,
        phone,
      }}
      columns={[
        {
          id: "shop",
          title: "Shop",
          links: menu.map(({ title, path }) => ({
            id: path,
            label: title,
            href: localizedPath(channel, path),
          })),
        },
        {
          id: "help",
          title: "Help",
          links: [
            {
              id: "contact",
              label: "Contact & shops",
              href: localizedPath(channel, "/contact"),
            },
            ...toLinks(whatsapp ? [{ label: "WhatsApp", url: whatsapp }] : []),
            {
              id: "account",
              label: "My account",
              href: localizedPath(channel, "/account"),
            },
            ...toLinks(APPS),
          ],
        },
        { id: "follow", title: "Follow us", links: toLinks(socials) },
      ]}
      legal={`© ${new Date().getFullYear()} Jersey Pasal Nepal. All rights reserved.`}
      paymentMethods={paymentMethods}
      // Without a newsletter the component would keep its column empty.
      className={{ "0.0": "lg:grid-cols-[2fr_1fr_1fr_1fr]" }}
    />
  )
}
