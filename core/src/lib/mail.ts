/**
 * Who sends the site's email, read from the environment: any SMTP server, Resend, or nobody
 * —and then the messages are written to the log.
 */
export type MailSettings =
  | { kind: 'resend'; from: string; apiKey: string }
  | {
      kind: 'smtp'
      from: string
      host: string
      port: number
      secure: boolean
      requireTLS: boolean
      auth?: { user: string; pass: string }
    }

type Env = Record<string, string | undefined>

const RESEND_SANDBOX = 'onboarding@resend.dev'

export function mailSettings(env: Env = process.env): MailSettings | null {
  const { SMTP_HOST: host, SMTP_USER: user, RESEND_API_KEY: apiKey } = env

  if (host) {
    const port = Number(env.SMTP_PORT) || 587
    // `.env.example` arrives with Resend's sandbox sender. No other server may send as it.
    const written = env.EMAIL_FROM === RESEND_SANDBOX ? undefined : env.EMAIL_FROM
    const from = written || (user?.includes('@') ? user : undefined)
    if (!from) throw new Error('Falta EMAIL_FROM: la dirección desde la que escribe la web.')

    return {
      kind: 'smtp',
      from,
      host,
      port,
      // 465 is encrypted from the first byte; the others start in the clear and upgrade.
      secure: port === 465,
      // With a password in play the upgrade is not optional: without this, a server —or
      // someone in between— that does not offer it gets the password in the clear.
      requireTLS: Boolean(user),
      ...(user ? { auth: { user, pass: env.SMTP_PASS ?? '' } } : {}),
    }
  }

  return apiKey ? { kind: 'resend', from: env.EMAIL_FROM || RESEND_SANDBOX, apiKey } : null
}
