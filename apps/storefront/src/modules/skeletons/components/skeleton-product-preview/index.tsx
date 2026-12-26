import { Skeleton } from "@xsite/common/client"

/** Same size as a product card. */
const SkeletonProductPreview = () => (
  <div className="flex flex-col gap-2 border border-border p-2.5">
    <Skeleton className="aspect-square w-full" />
    <div className="h-11">
      <Skeleton className="h-3.5 w-4/5" />
    </div>
    <Skeleton className="h-5 w-16" />
  </div>
)

export default SkeletonProductPreview
