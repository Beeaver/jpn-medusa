import SkeletonAccount from "@modules/skeletons/templates/skeleton-account"

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-12 md:px-8">
      <SkeletonAccount />
    </div>
  )
}
