import PlaceholderImage from "@modules/common/icons/placeholder-image"
import Image from "next/image"

/** Small product photo. The product's name always stands next to it. */
export default function ItemImage({
  src,
  className = "size-16",
}: {
  src?: string | null
  className?: string
}) {
  return (
    <span
      className={`relative flex shrink-0 items-center justify-center overflow-hidden bg-muted text-muted-foreground ${className}`}
    >
      {src ? (
        <Image src={src} alt="" fill sizes="96px" className="object-cover" />
      ) : (
        <PlaceholderImage size={20} />
      )}
    </span>
  )
}
