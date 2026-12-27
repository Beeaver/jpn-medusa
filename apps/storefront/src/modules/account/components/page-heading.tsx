export default function PageHeading({
  title,
  children,
}: {
  title: string
  children: string
}) {
  return (
    <div className="mb-8">
      <h1 className="text-2xl font-semibold sm:text-3xl">{title}</h1>
      <p className="mt-1 max-w-prose text-muted-foreground">{children}</p>
    </div>
  )
}
