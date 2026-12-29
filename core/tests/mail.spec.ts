import { describe, expect, it } from 'vitest'
import { mailSettings } from '../src/lib/mail.js'

describe('who sends the email', () => {
  it('is nobody without a provider', () => {
    expect(mailSettings({})).toBeNull()
    expect(mailSettings({ EMAIL_FROM: 'hola@ejemplo.es' })).toBeNull()
  })

  it('is Resend with its key, from its sandbox until there is a domain', () => {
    expect(mailSettings({ RESEND_API_KEY: 're' })).toEqual({
      kind: 'resend',
      from: 'onboarding@resend.dev',
      apiKey: 're',
    })
    expect(mailSettings({ RESEND_API_KEY: 're', EMAIL_FROM: 'hola@ejemplo.es' })).toMatchObject({
      from: 'hola@ejemplo.es',
    })
  })

  it('is the SMTP server someone wrote, even with a Resend key still around', () => {
    expect(
      mailSettings({
        RESEND_API_KEY: 're',
        SMTP_HOST: 'smtp.ejemplo.es',
        SMTP_USER: 'web',
        SMTP_PASS: 'clave',
        EMAIL_FROM: 'hola@ejemplo.es',
      }),
    ).toEqual({
      kind: 'smtp',
      from: 'hola@ejemplo.es',
      host: 'smtp.ejemplo.es',
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: 'web', pass: 'clave' },
    })
  })

  it('encrypts from the first byte only on 465', () => {
    const at = (SMTP_PORT: string) => mailSettings({ SMTP_HOST: 'h', EMAIL_FROM: 'a@b.es', SMTP_PORT })
    expect(at('465')).toMatchObject({ port: 465, secure: true })
    expect(at('2525')).toMatchObject({ port: 2525, secure: false })
    expect(at('no es un puerto')).toMatchObject({ port: 587 })
  })

  it('without a user there is no password to protect', () => {
    const settings = mailSettings({ SMTP_HOST: 'relay', EMAIL_FROM: 'a@b.es' })
    expect(settings).toMatchObject({ requireTLS: false })
    expect(settings).not.toHaveProperty('auth')
  })

  it('a user with no password is sent as such, for the server to refuse', () => {
    expect(mailSettings({ SMTP_HOST: 'h', SMTP_USER: 'a@b.es' })).toMatchObject({
      auth: { user: 'a@b.es', pass: '' },
    })
  })

  it("does not send as Resend's sandbox through someone else's server", () => {
    const env = { SMTP_HOST: 'h', EMAIL_FROM: 'onboarding@resend.dev' }
    expect(mailSettings({ ...env, SMTP_USER: 'web@ejemplo.es' })).toMatchObject({ from: 'web@ejemplo.es' })
    expect(() => mailSettings({ ...env, SMTP_USER: 'web' })).toThrow('Falta EMAIL_FROM')
    expect(() => mailSettings(env)).toThrow('Falta EMAIL_FROM')
  })

  it('reads the real environment when it is not given one', () => {
    process.env.RESEND_API_KEY = 'real'
    expect(mailSettings()).toMatchObject({ apiKey: 'real' })
    delete process.env.RESEND_API_KEY
  })
})
