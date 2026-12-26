import type {
  Logger,
  ProviderSendNotificationDTO,
  ProviderSendNotificationResultsDTO,
} from "@medusajs/framework/types"
import {
  AbstractNotificationProviderService,
  MedusaError,
} from "@medusajs/framework/utils"
import { createTransport, type Transporter } from "nodemailer"

export type SmtpOptions = {
  host?: string
  port?: string | number
  user?: string
  password?: string
  /** For example: Jersey Pasal Nepal <no-reply@example.com> */
  from?: string
}

/**
 * Sends the "email" channel over any SMTP server (Zoho on beta). Callers pass
 * the finished email in `content`, which Medusa does not store, so sign-in
 * codes never end up in the notification table.
 *
 * Without settings, development prints emails to the log and production
 * refuses to send.
 */
export default class SmtpNotificationService extends AbstractNotificationProviderService {
  static identifier = "smtp"

  private readonly logger: Logger
  private readonly from?: string
  private readonly transport?: Transporter

  constructor({ logger }: { logger: Logger }, options: SmtpOptions = {}) {
    super()
    this.logger = logger
    this.from = options.from

    if (options.host && options.from) {
      const port = Number(options.port) || 587
      this.transport = createTransport({
        host: options.host,
        port,
        secure: port === 465,
        // Never send the password or a code unencrypted. A mail catcher on
        // this machine has no TLS.
        requireTLS: !["localhost", "127.0.0.1"].includes(options.host),
        auth: options.user
          ? { user: options.user, pass: options.password }
          : undefined,
        // The customer is waiting on the page.
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      })
    }
  }

  async send(
    notification: ProviderSendNotificationDTO
  ): Promise<ProviderSendNotificationResultsDTO> {
    const { to, content } = notification
    if (!content?.subject || !(content.html || content.text)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "An email needs a subject and a body"
      )
    }

    if (!this.transport) {
      if (process.env.NODE_ENV === "production") {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "Email is not set up: SMTP_HOST and SMTP_FROM are missing"
        )
      }
      this.logger.info(
        `Email to ${to}: ${content.subject}\n${content.text ?? content.html}`
      )
      return {}
    }

    const sent = await this.transport.sendMail({
      from: notification.from || this.from,
      to,
      subject: content.subject,
      text: content.text,
      html: content.html,
    })
    return { id: sent.messageId }
  }
}
