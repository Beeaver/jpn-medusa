import { Skeleton } from "@xsite/common/client"
const SkeletonOrderConfirmedHeader = () => {
  return (
    <div className="flex flex-col gap-y-2 pb-10">
      <Skeleton className="w-2/5 h-4" />
      <Skeleton className="w-3/6 h-6" />
      <div className="flex gap-x-4">
        <Skeleton className="w-16 h-4" />
        <Skeleton className="w-12 h-4" />
      </div>
    </div>
  )
}

export default SkeletonOrderConfirmedHeader
