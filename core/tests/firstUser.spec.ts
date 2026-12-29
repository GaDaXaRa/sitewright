import { afterEach, describe, expect, it, vi } from 'vitest'
import { isStrangerSigningUp } from '../src/lib/firstUser.js'
import { usersCollection } from '../src/payload/users.js'

const stranger = { operation: 'create', api: 'REST', signedIn: false, production: true }

describe('a stranger signing up', () => {
  it('is refused on a live site, whichever API they come through', () => {
    expect(isStrangerSigningUp(stranger)).toBe(true)
    expect(isStrangerSigningUp({ ...stranger, api: 'GraphQL' })).toBe(true)
  })

  it('leaves alone the seed, a signed-in user, development and everything but creating', () => {
    expect(isStrangerSigningUp({ ...stranger, api: 'local' })).toBe(false)
    expect(isStrangerSigningUp({ ...stranger, signedIn: true })).toBe(false)
    expect(isStrangerSigningUp({ ...stranger, production: false })).toBe(false)
    expect(isStrangerSigningUp({ ...stranger, operation: 'login' })).toBe(false)
  })
})

describe('the users collection', () => {
  afterEach(() => vi.unstubAllEnvs())

  const run = (req: object, operation = 'create') => {
    const args = { data: {} }
    const [hook] = usersCollection().hooks!.beforeOperation!
    return { args, result: () => hook({ args, operation, req } as never) }
  }

  it('answers 403 with a message a person can act on', () => {
    vi.stubEnv('NODE_ENV', 'production')

    expect(run({ payloadAPI: 'REST', user: null }).result).toThrow(
      expect.objectContaining({ status: 403, isPublic: true, message: expect.stringContaining('npm run seed') }),
    )
  })

  it('hands the operation back untouched otherwise', () => {
    vi.stubEnv('NODE_ENV', 'production')
    const seed = run({ payloadAPI: 'local', user: null })
    const colleague = run({ payloadAPI: 'REST', user: { id: 1 } })

    expect(seed.result()).toBe(seed.args)
    expect(colleague.result()).toBe(colleague.args)
  })
})
