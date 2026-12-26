import { HttpTypes } from "@medusajs/types"

/** Read-only: the store can't change a customer's email yet. */
const ProfileEmail = ({ customer }: { customer: HttpTypes.StoreCustomer }) => (
  <div
    className="flex flex-col text-small-regular"
    data-testid="account-email-editor"
  >
    <span className="uppercase text-ui-fg-base">Email</span>
    <span className="font-semibold" data-testid="current-info">
      {customer.email}
    </span>
  </div>
)

export default ProfileEmail
