import repeat from "@lib/util/repeat"
import SkeletonProductPreview from "@modules/skeletons/components/skeleton-product-preview"
import { Skeleton } from "@xsite/common/client"

const SkeletonRelatedProducts = () => (
  <div className="content-container py-10" aria-busy>
    <Skeleton className="mb-6 h-8 w-56" />
    <ul className="grid grid-cols-2 gap-3.5 lg:grid-cols-3 xl:grid-cols-5">
      {repeat(5).map((index) => (
        <li
          key={index}
          className={
            index > 2 ? "max-xl:hidden" : index > 1 ? "max-lg:hidden" : ""
          }
        >
          <SkeletonProductPreview />
        </li>
      ))}
    </ul>
  </div>
)

export default SkeletonRelatedProducts
