"use client"

import { getSiteContent } from "@lib/site-content"
import { Heading } from "@modules/common/components/ui"
import { useParams } from "next/navigation"

const Help = () => {
  const { phone, whatsapp } = getSiteContent(useParams().countryCode)
  if (!phone && !whatsapp) return null

  return (
    <div className="mt-6">
      <Heading className="text-base-semi">Need help?</Heading>
      <ul className="text-base-regular my-2 gap-y-2 flex flex-col">
        {phone && (
          <li>
            <a href={`tel:${phone.replace(/\s/g, "")}`}>Call {phone}</a>
          </li>
        )}
        {whatsapp && (
          <li>
            <a href={whatsapp} target="_blank" rel="noreferrer">
              Message us on WhatsApp
            </a>
          </li>
        )}
      </ul>
    </div>
  )
}

export default Help
