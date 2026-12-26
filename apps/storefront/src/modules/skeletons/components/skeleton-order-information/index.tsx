import SkeletonCartTotals from "@modules/skeletons/components/skeleton-cart-totals"
import { Skeleton } from "@xsite/common/client"

const SkeletonOrderInformation = () => {
  return (
    <div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 py-10 border-b border-gray-200">
        <div className="flex flex-col">
          <Skeleton className="w-32 h-4 mb-4" />
          <Skeleton className="w-2/6 h-3" />
          <Skeleton className="w-3/6 h-3 my-2" />
          <Skeleton className="w-1/6 h-3" />
        </div>
        <div className="flex flex-col">
          <Skeleton className="w-32 h-4 mb-4" />
          <Skeleton className="w-2/6 h-3" />
          <Skeleton className="w-3/6 h-3 my-2" />
          <Skeleton className="w-2/6 h-3" />
          <Skeleton className="w-1/6 h-3 mt-2" />
          <Skeleton className="w-32 h-4 my-4" />
          <Skeleton className="w-1/6 h-3" />
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 py-10">
        <div className="flex flex-col">
          <Skeleton className="w-32 h-4 mb-4" />
          <Skeleton className="w-2/6 h-3" />
          <Skeleton className="w-3/6 h-3 my-4" />
        </div>

        <SkeletonCartTotals />
      </div>
    </div>
  )
}

export default SkeletonOrderInformation
