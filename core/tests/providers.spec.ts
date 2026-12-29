import { describe, expect, it } from 'vitest'
import { siteProviders } from '../src/lib/providers.js'

describe('who runs the site', () => {
  it('recognises the usual three on Vercel', () => {
    expect(
      siteProviders({
        VERCEL: '1',
        DATABASE_URL: 'postgresql://u:p@ep-algo-pooler.eu-central-1.aws.neon.tech/db?sslmode=require',
        RESEND_API_KEY: 're_x',
      }),
    ).toEqual({ hosting: 'Vercel', database: 'Neon', email: 'Resend', analytics: 'Vercel Analytics' })
  })

  it('names nobody it does not recognise', () => {
    const none = { hosting: null, database: null, email: null, analytics: null }

    expect(siteProviders({})).toEqual(none)
    expect(siteProviders({ DATABASE_URL: 'no es una dirección' })).toEqual(none)
    expect(siteProviders({ DATABASE_URL: 'postgresql://u:p@db:5432/neon.tech' })).toEqual(none)
    expect(siteProviders({ DATABASE_URL: 'postgresql://u:p@neon.tech.example.com/db' })).toEqual(none)
  })

  it('believes what the owner wrote over what it recognises, but measures only on Vercel', () => {
    const written = { HOSTING_PROVIDER: 'Hetzner', DATABASE_PROVIDER: 'Aiven', EMAIL_PROVIDER: 'Mailjet' }
    const named = { hosting: 'Hetzner', database: 'Aiven', email: 'Mailjet' }

    expect(siteProviders(written)).toEqual({ ...named, analytics: null })
    expect(
      siteProviders({
        ...written,
        VERCEL: '1',
        RESEND_API_KEY: 're_x',
        DATABASE_URL: 'postgresql://u:p@ep.neon.tech/db',
      }),
    ).toEqual({ ...named, analytics: 'Vercel Analytics' })
  })

  it('does not name Resend when another server sends the email', () => {
    expect(siteProviders({ RESEND_API_KEY: 're_x', SMTP_HOST: 'smtp.ejemplo.es' }).email).toBeNull()
  })

  it('reads the real environment when it is not given one', () => {
    process.env.HOSTING_PROVIDER = 'OVH'
    expect(siteProviders().hosting).toBe('OVH')
    delete process.env.HOSTING_PROVIDER
  })
})
