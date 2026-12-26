import Bag from "@modules/cart/components/bag"

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-3xl py-6">
      <Bag isLoading />
    </div>
  )
}
