import repeat from "@lib/util/repeat"
import { Skeleton } from "@xsite/common/client"

const SkeletonAccount = () => (
  <div className="flex w-full flex-col gap-8" aria-busy>
    <div className="flex flex-col gap-4">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-4 w-full max-w-md" />
    </div>
    {repeat(3).map((index) => (
      <Skeleton key={index} className="h-24 w-full" />
    ))}
  </div>
)

export default SkeletonAccount
