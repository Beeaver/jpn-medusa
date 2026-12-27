import { emailButton, emailPage, SHOP } from "../email/layout"
import { EXPIRES_IN_MINUTES } from "./rules"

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
    html: emailPage(`
        <p style="margin:0 0 8px;font-size:15px">Your sign-in code is</p>
        <p style="margin:0 0 24px;font-size:34px;font-weight:bold;letter-spacing:6px">${code}</p>
        <p style="margin:0 0 24px">${emailButton(link, "Sign in with one tap")}</p>
        <p style="margin:0;font-size:13px;line-height:1.5;color:#52525b">${note}</p>`),
  }
}
