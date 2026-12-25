import { getChannel } from "@lib/channels"
import { listCards } from "@lib/data/catalogue"
import { getCollectionByHandle } from "@lib/data/collections"
import { NextRequest, NextResponse } from "next/server"

/** The next products of a listing, loaded while scrolling. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const channel = getChannel(searchParams.get("channel"))

  if (!channel) {
    return NextResponse.json({ message: "Unknown channel" }, { status: 400 })
  }

  const handle = searchParams.get("in_collection")
  const collection = handle ? await getCollectionByHandle(handle) : undefined

  if (collection === null) {
    return NextResponse.json({ message: "Unknown collection" }, { status: 404 })
  }

  const params = Object.fromEntries(
    Array.from(new Set(searchParams.keys())).map((key) => [
      key,
      searchParams.getAll(key),
    ])
  )
  const cards = await listCards(
    {
      countryCode: channel.slug,
      query: searchParams.get("q")?.trim() || undefined,
      category: searchParams.get("in_category") ?? undefined,
      collection,
    },
    params
  )

  return NextResponse.json({ cards })
}
