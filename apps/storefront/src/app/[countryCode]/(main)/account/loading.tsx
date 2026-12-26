import SkeletonAccount from "@modules/skeletons/templates/skeleton-account"

export default function Loading() {
  return (
    <div className="content-container max-w-5xl py-12 small:py-24">
      <SkeletonAccount />
    </div>
  )
}
