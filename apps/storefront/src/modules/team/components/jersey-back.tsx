import { JerseyRole } from "@lib/util/team"

/** The back of a jersey with a name and number, as a drawing. */
export default function JerseyBack({
  name,
  number,
  role = "player",
}: {
  name: string
  number: string
  role?: JerseyRole
}) {
  return (
    <svg
      viewBox="0 0 120 120"
      role="img"
      aria-label={`Back of the jersey: name ${name || "none"}, number ${
        number || "none"
      }`}
      className={
        role === "goalkeeper" ? "w-full text-foreground" : "w-full text-primary"
      }
    >
      <path
        d="M40 10c8 8 32 8 40 0l30 14-9 25-12-5v66H31V44l-12 5-9-25z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <g fill="#fff" textAnchor="middle" fontWeight="600">
        <text
          x="60"
          y="40"
          fontSize={name.length > 12 ? 7 : 9}
          // Long names are drawn closer together, so they stay on the jersey.
          {...(name.length > 8 && {
            textLength: 50,
            lengthAdjust: "spacingAndGlyphs",
          })}
        >
          {name.toUpperCase()}
        </text>
        <text
          x="60"
          y="82"
          fontSize={number.length > 2 ? 26 : 34}
          className="font-display"
        >
          {number}
        </text>
      </g>
    </svg>
  )
}
