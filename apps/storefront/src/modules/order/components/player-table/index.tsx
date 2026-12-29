type Row = {
  name: string
  number: string
  size?: string | null
  quantity: number
}

/** What is printed on which jersey. */
export default function PlayerTable({
  caption,
  rows,
}: {
  caption: string
  rows: Row[]
}) {
  return (
    <table className="mt-3 w-full table-fixed text-left text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead className="border-b border-border text-xs text-muted-foreground">
        <tr>
          <th scope="col" className="w-2/5 py-2 pr-2 font-normal">
            Jersey name
          </th>
          <th scope="col" className="py-2 pr-2 font-normal">
            Number
          </th>
          <th scope="col" className="py-2 pr-2 font-normal">
            Size
          </th>
          <th scope="col" className="py-2 text-right font-normal">
            Quantity
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.map(({ name, number, size, quantity }, index) => (
          <tr key={index} className="align-top">
            <td className="break-words py-2 pr-2 font-medium uppercase">
              {name || "-"}
            </td>
            <td className="py-2 pr-2 tabular-nums">{number || "-"}</td>
            <td className="break-words py-2 pr-2">{size || "-"}</td>
            <td className="py-2 text-right tabular-nums">{quantity}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
