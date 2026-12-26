import { getTeamLink } from "@lib/data/team"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import TeamLinkForm from "@modules/team/templates/team-link-form"
import { Metadata } from "next"

// Whoever has the address can fill in the list, so keep it out of search
// engines and out of the requests other sites get.
export const metadata: Metadata = {
  title: "Your team's jerseys | Jersey Pasal Nepal",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}

export default async function TeamLinkPage(props: {
  params: Promise<{ token: string }>
}) {
  const { token } = await props.params
  const team = await getTeamLink(token)

  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-8 md:px-8">
      {team ? (
        <TeamLinkForm token={token} team={team} />
      ) : (
        <div className="py-10">
          <h1 className="text-2xl font-semibold">This link no longer works</h1>
          <p className="mt-2 max-w-prose text-muted-foreground">
            It has expired, was replaced by a newer one, or your list is already
            confirmed. Please ask us for a new link if something needs to
            change.
          </p>
          <LocalizedClientLink
            href="/contact"
            className="mt-4 inline-block font-semibold underline underline-offset-4"
          >
            Contact us
          </LocalizedClientLink>
        </div>
      )}
    </div>
  )
}
