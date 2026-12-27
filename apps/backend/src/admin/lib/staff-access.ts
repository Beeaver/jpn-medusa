import { useQuery } from "@tanstack/react-query"

export type StaffMember = {
  email: string
  name: string
  status: "active" | "invited" | "not_invited"
  full_access: boolean
  sales_channel_ids: string[]
}

export type Channel = { id: string; name: string }

declare const __BACKEND_URL__: string | undefined

export async function adminFetch<T>(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET"
): Promise<T> {
  const base =
    typeof __BACKEND_URL__ === "string" ? __BACKEND_URL__.replace(/\/$/, "") : ""
  // The browser sets the type of a form itself, with its boundary.
  const isForm = body instanceof FormData
  const response = await fetch(`${base}/admin/${path}`, {
    method,
    credentials: "include",
    headers:
      body && !isForm ? { "content-type": "application/json" } : undefined,
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.message ?? "Something went wrong. Try again.")
  }
  return data
}

export const useMyAccess = () =>
  useQuery({
    queryKey: ["staff-access", "me"],
    queryFn: () =>
      adminFetch<{ full_access: boolean; channels: Channel[] }>(
        "staff-access/me"
      ),
    staleTime: 60_000,
  })
