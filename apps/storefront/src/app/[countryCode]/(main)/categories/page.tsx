import { listFilledCategories } from "@lib/data/catalogue"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { Metadata } from "next"

export const metadata: Metadata = {
  title: "All categories | Jersey Pasal Nepal",
  description: "Every category at Jersey Pasal Nepal.",
}

export default async function CategoriesPage(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params
  const categories = await listFilledCategories(countryCode)

  return (
    <div className="content-container py-8">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight text-foreground">
        All categories
      </h1>
      <ul
        className="grid gap-3 xsmall:grid-cols-2 medium:grid-cols-3"
        data-testid="all-categories"
      >
        {categories.map(({ id, name, handle, children }) => (
          <li key={id} className="border border-border p-5">
            <LocalizedClientLink
              href={`/categories/${handle}`}
              className="font-semibold text-foreground transition-colors hover:text-primary"
            >
              {name}
            </LocalizedClientLink>
            {children.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
                {children.map((child) => (
                  <li key={child.id}>
                    <LocalizedClientLink
                      href={`/categories/${child.handle}`}
                      className="text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {child.name}
                    </LocalizedClientLink>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
