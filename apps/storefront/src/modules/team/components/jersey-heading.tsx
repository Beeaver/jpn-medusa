import { TeamJersey } from "@lib/util/team"
import Image from "next/image"
import { ReactNode } from "react"

export default function JerseyHeading({
  jersey,
  note,
  children,
}: {
  jersey: Pick<TeamJersey, "title" | "thumbnail" | "role">
  note?: string
  children?: ReactNode
}) {
  return (
    <div className="flex items-center gap-3">
      {jersey.thumbnail && (
        <Image
          src={jersey.thumbnail}
          alt=""
          width={56}
          height={56}
          className="size-14 shrink-0 bg-muted object-cover"
        />
      )}
      <div className="min-w-0 flex-1">
        <h2 className="font-semibold">{jersey.title}</h2>
        <p className="text-sm text-muted-foreground">
          {[jersey.role === "goalkeeper" && "Goalkeeper jersey", note]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      {children}
    </div>
  )
}
