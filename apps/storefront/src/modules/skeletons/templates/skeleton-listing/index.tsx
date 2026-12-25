import SkeletonProductGrid from "@modules/skeletons/templates/skeleton-product-grid"

const SkeletonListing = () => (
  <div className="content-container flex items-start gap-10 py-6" aria-busy>
    <div className="hidden w-60 shrink-0 animate-pulse flex-col gap-4 small:flex">
      {["w-32", "w-40", "w-28", "w-36", "w-32"].map((width, index) => (
        <div key={index} className={`h-4 bg-muted ${width}`} />
      ))}
    </div>
    <div className="min-w-0 flex-1">
      <div className="mb-10 h-8 w-48 animate-pulse bg-muted" />
      <SkeletonProductGrid numberOfProducts={12} />
    </div>
  </div>
)

export default SkeletonListing
