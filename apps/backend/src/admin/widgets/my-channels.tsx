import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Text } from "@medusajs/ui"
import { useEffect } from "react"
import { useMyAccess } from "../lib/staff-access"

/** Pages the API refuses to limited staff. Hiding is only tidiness. */
const OWNER_PAGES = [
  "esewa-payments",
  "saleor-migration",
  "saleor-archive",
  "settings/users",
  "settings/publishable-api-keys",
  "settings/secret-api-keys",
  "settings/workflows",
  "settings/audit-logs",
  "settings/staff-access",
]
const STYLE_ID = "staff-access-hidden-pages"

/** Tells limited staff which orders they are looking at. */
const MyChannels = () => {
  const { data } = useMyAccess()
  const limited = data ? !data.full_access : undefined

  // Kept in the page head, because the settings pages have their own sidebar.
  useEffect(() => {
    document.getElementById(STYLE_ID)?.remove()
    if (limited) {
      const style = document.createElement("style")
      style.id = STYLE_ID
      style.textContent = `${OWNER_PAGES.map(
        (page) => `aside a[href$="/${page}"]`
      ).join(",")}{display:none}`
      document.head.append(style)
    }
  }, [limited])

  if (!data || data.full_access) {
    return null
  }
  const names = data.channels.map((channel) => channel.name).join(", ")
  return (
    <div className="shadow-elevation-card-rest bg-ui-bg-base rounded-md px-3 py-2">
      <Text size="xsmall" leading="compact" className="text-ui-fg-subtle">
        {names ? "Your orders" : "No channel yet"}
      </Text>
      <Text size="small" leading="compact" weight="plus">
        {names || "Ask an owner to give you access to a channel."}
      </Text>
    </div>
  )
}

export const config = defineWidgetConfig({ zone: "sidebar.settings.before" })

export default MyChannels
