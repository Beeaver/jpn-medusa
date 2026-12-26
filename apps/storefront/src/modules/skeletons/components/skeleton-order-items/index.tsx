import { Skeleton } from "@xsite/common/client"
const SkeletonOrderItems = () => {
  return (
    <div className="flex flex-col gap-y-4 py-10 border-y border-gray-200">
      <div className="grid grid-cols-[122px_1fr] gap-x-4">
        <Skeleton className="w-full aspect-[29/34]" />
        <div className="flex items-start justify-between">
          <div className="flex flex-col gap-y-2">
            <Skeleton className="w-48 h-6" />
            <Skeleton className="w-24 h-4" />
            <Skeleton className="w-32 h-4" />
          </div>
          <Skeleton className="w-32 h-6" />
        </div>
      </div>

      <div className="grid grid-cols-[122px_1fr] gap-x-4">
        <Skeleton className="w-full aspect-[29/34]" />
        <div className="flex items-start justify-between">
          <div className="flex flex-col gap-y-2">
            <Skeleton className="w-48 h-6" />
            <Skeleton className="w-24 h-4" />
            <Skeleton className="w-32 h-4" />
          </div>
          <Skeleton className="w-32 h-6" />
        </div>
      </div>

      <div className="grid grid-cols-[122px_1fr] gap-x-4">
        <Skeleton className="w-full aspect-[29/34]" />
        <div className="flex items-start justify-between">
          <div className="flex flex-col gap-y-2">
            <Skeleton className="w-48 h-6" />
            <Skeleton className="w-24 h-4" />
            <Skeleton className="w-32 h-4" />
          </div>
          <Skeleton className="w-32 h-6" />
        </div>
      </div>
    </div>
  )
}

export default SkeletonOrderItems
