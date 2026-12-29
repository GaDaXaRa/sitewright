/**
 * Who actually runs this site, for the pages that have to name them.
 *
 * The privacy policy named Vercel, Neon and Resend on every site, which was true until one
 * moved out: from then on it declared processors that no longer saw anything and left out
 * the ones that did. Where the site runs is a fact of the deployment, not of the code, so
 * it is read from the environment.
 *
 * What cannot be recognised is `null`, never a guess: the page then says there is a
 * provider without naming it, and the site's owner names it with a variable.
 */
export type Providers = {
  hosting: string | null
  database: string | null
  email: string | null
  /** The visit counter that is really loaded. `null` means nothing is measured. */
  analytics: string | null
}

type Env = Record<string, string | undefined>

function databaseHost(url: string | undefined): string {
  try {
    return new URL(url as string).hostname
  } catch {
    return ''
  }
}

export function siteProviders(env: Env = process.env): Providers {
  const onVercel = Boolean(env.VERCEL)
  return {
    hosting: env.HOSTING_PROVIDER || (onVercel ? 'Vercel' : null),
    database:
      env.DATABASE_PROVIDER || (databaseHost(env.DATABASE_URL).endsWith('.neon.tech') ? 'Neon' : null),
    email: env.EMAIL_PROVIDER || (env.RESEND_API_KEY && !env.SMTP_HOST ? 'Resend' : null),
    // Its script is served by Vercel itself: anywhere else it is a 404 on every page.
    analytics: onVercel ? 'Vercel Analytics' : null,
  }
}
