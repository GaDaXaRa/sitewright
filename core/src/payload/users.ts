import type { CollectionBeforeOperationHook, CollectionConfig } from 'payload'
import { isStrangerSigningUp } from '../lib/firstUser.js'

/**
 * Nobody creates a panel user from outside on a live site, not even the first one.
 *
 * A plain error with its status rather than Payload's `Forbidden`: importing the class
 * would tie this package to one copy of Payload, and the REST layer only reads these two.
 */
export const refuseStrangers: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  const refused = isStrangerSigningUp({
    operation,
    api: req.payloadAPI,
    signedIn: Boolean(req.user),
    production: process.env.NODE_ENV === 'production',
  })
  if (refused) {
    throw Object.assign(new Error('El primer usuario se crea con npm run seed.'), {
      status: 403,
      isPublic: true,
    })
  }
  return args
}

/**
 * The panel's users.
 *
 * Two things are not Payload's default. One is that a live site refuses to hand the panel to
 * whoever registers first (see `refuseStrangers`). The other is the session cookie: Payload does not mark
 * it `secure` on its own, so the admin session travelled without that attribute and a
 * single http:// request to the domain would send it in the clear, before the redirect to
 * https could save it. Development is served over http, where marking it would break login.
 */
export function usersCollection(slug = 'users'): CollectionConfig {
  return {
    slug,
    labels: { singular: 'Usuario', plural: 'Usuarios' },
    admin: { useAsTitle: 'email' },
    auth: {
      cookies: {
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'Lax',
      },
    },
    hooks: { beforeOperation: [refuseStrangers] },
    fields: [],
  }
}
