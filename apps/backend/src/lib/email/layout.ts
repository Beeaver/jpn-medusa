export const SHOP = "Jersey Pasal Nepal"

/** Whether this server can send emails. Development prints them. */
export const canSendEmail = () =>
  process.env.NODE_ENV !== "production" ||
  !!(process.env.SMTP_HOST && process.env.SMTP_FROM)

export const escapeHtml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")

/** `href` and `label` have to be escaped or built from checked parts. */
export const emailButton = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;padding:14px 24px;background:#e50914;color:#ffffff;font-size:15px;font-weight:bold;text-decoration:none;border-radius:6px">${label}</a>`

/** The shop's frame around the HTML of an email. */
export const emailPage = (content: string) => `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#1a202c">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:#ffffff;border-radius:8px">
      <tr><td style="padding:32px">
        <p style="margin:0 0 24px;font-size:16px;font-weight:bold">${SHOP}</p>${content}
      </td></tr>
    </table>
  </td></tr></table>
</body>
</html>`
