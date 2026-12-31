import SkeletonProductGrid from "@modules/skeletons/templates/skeleton-product-grid"
import { Skeleton } from "@xsite/common/client"

const SkeletonListing = () => (
  <div
    className="content-container py-6 md:grid md:grid-cols-[15rem_minmax(0,1fr)] md:gap-x-10"
    aria-busy
  >
    <div className="hidden flex-col gap-4 p-2 md:flex">
      {["w-32", "w-40", "w-28", "w-36", "w-32"].map((width, index) => (
        <Skeleton key={index} className={`h-4 ${width}`} />
      ))}
    </div>
    <div className="min-w-0">
      <Skeleton className="mb-10 h-8 w-48" />
      <SkeletonProductGrid numberOfProducts={12} />
    </div>
  </div>
)

export default SkeletonListing
