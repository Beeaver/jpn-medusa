import repeat from "@lib/util/repeat"
import { Skeleton } from "@xsite/common/client"

/** Follows Checkout1: title, four steps, then the step beside the summary. */
const SkeletonCheckout = () => (
  <div className="mx-auto max-w-5xl px-4 py-8 md:px-8" aria-busy>
    <Skeleton className="mb-6 h-8 w-40" />
    <div className="mb-8 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {repeat(4).map((index) => (
        <Skeleton key={index} className="h-10" />
      ))}
    </div>
    <div className="grid items-start gap-8 lg:grid-cols-[1.4fr_1fr]">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-6 w-32" />
        {repeat(3).map((index) => (
          <Skeleton key={index} className="h-16" />
        ))}
        <Skeleton className="h-12" />
      </div>
      <Skeleton className="h-80" />
    </div>
  </div>
)

export default SkeletonCheckout
