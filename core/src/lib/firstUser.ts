/**
 * Whether a request is a stranger trying to create a panel user on a live site.
 *
 * While the users table is empty, Payload lets whoever arrives first register and hands
 * them the panel. A live site gets its first user from the seed, through the Local API, so
 * over the network that offer has no legitimate use — and it stays open from the first
 * deploy until somebody seeds.
 *
 * It looks at **who is asking and how**, never at the address: the site's proxy already
 * closed the known routes, and Payload's router ignores case, so `/FIRST-REGISTER` walked
 * straight past it.
 */
export function isStrangerSigningUp({
  operation,
  api,
  signedIn,
  production,
}: {
  operation: string
  /** How the request reached Payload: `local` for the seed, `REST` or `GraphQL` otherwise. */
  api: string
  signedIn: boolean
  production: boolean
}): boolean {
  return production && operation === 'create' && api !== 'local' && !signedIn
}
