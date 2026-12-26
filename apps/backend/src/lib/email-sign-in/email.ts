import { EXPIRES_IN_MINUTES } from "./rules"

const SHOP = "Jersey Pasal Nepal"

export function signInEmail({ code, link }: { code: string; link: string }) {
  const note = `They work once, for ${EXPIRES_IN_MINUTES} minutes. If you didn't ask for this email, you can ignore it.`

  return {
    subject: `${code} is your ${SHOP} sign-in code`,
    text: [
      `Your ${SHOP} sign-in code is ${code}`,
      `Or open this link to sign in:\n${link}`,
      note,
    ].join("\n\n"),
    // `code` is six digits and `link` is built from checked parts, so neither
    // needs escaping.
    html: `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#1a202c">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:#ffffff;border-radius:8px">
      <tr><td style="padding:32px">
        <p style="margin:0 0 24px;font-size:16px;font-weight:bold">${SHOP}</p>
        <p style="margin:0 0 8px;font-size:15px">Your sign-in code is</p>
        <p style="margin:0 0 24px;font-size:34px;font-weight:bold;letter-spacing:6px">${code}</p>
        <p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;padding:14px 24px;background:#e50914;color:#ffffff;font-size:15px;font-weight:bold;text-decoration:none;border-radius:6px">Sign in with one tap</a></p>
        <p style="margin:0;font-size:13px;line-height:1.5;color:#52525b">${note}</p>
      </td></tr>
    </table>
  </td></tr></table>
</body>
</html>`,
  }
}
