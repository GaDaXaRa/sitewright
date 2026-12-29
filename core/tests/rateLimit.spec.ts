import { afterEach, describe, it, expect, vi } from 'vitest'
import {
  countSince,
  exceedsGlobalCeiling,
  IP_WINDOW_MS,
  MAX_GLOBAL,
  MAX_PER_IP,
  recordSubmission,
  requestIp,
  TOO_MANY_ERROR,
} from '../src/lib/rateLimit.js'

/**
 * Each submission sends two emails, one to the address typed in the form. Without these
 * brakes the site is a way to mail third parties, which burns the sending domain.
 */
describe('per-IP brake', () => {
  it('allows up to the cap inside the window, then refuses', () => {
    const now = 1_000_000
    let marks: number[] = []

    for (let i = 0; i < MAX_PER_IP; i++) {
      const result = recordSubmission(marks, now + i)
      expect(result.allowed).toBe(true)
      marks = result.marks
    }

    expect(recordSubmission(marks, now + MAX_PER_IP).allowed).toBe(false)
  })

  it('forgets what falls out of the window, so the list cannot grow forever', () => {
    const old = [1, 2, 3]
    // Past the window measured from the *last* mark, so none of the three survives.
    const result = recordSubmission(old, 3 + IP_WINDOW_MS + 1)

    expect(result.allowed).toBe(true)
    expect(result.marks).toHaveLength(1)
  })
})

describe('the window itself', () => {
  it('lasts a quarter of an hour, and the mark right on the edge is already out', () => {
    expect(IP_WINDOW_MS).toBe(15 * 60 * 1000)

    const result = recordSubmission([0, 1, 2], IP_WINDOW_MS)

    // now - t < window: a mark exactly one window old no longer counts.
    expect(result.marks).toEqual([1, 2, IP_WINDOW_MS])
  })

  it('says the same thing whichever ceiling was hit, and says something', () => {
    expect(TOO_MANY_ERROR).toContain('Espera unos minutos')
  })
})

describe('requestIp', () => {
  afterEach(() => vi.unstubAllEnvs())

  const chain = (value: string) => requestIp(new Headers({ 'x-forwarded-for': value }))

  it('reads the only address when the platform overwrites the header, as Vercel does', () => {
    expect(chain('203.0.113.9')).toBe('203.0.113.9')
  })

  it('believes the address our own proxy wrote, not the one the visitor made up', () => {
    expect(chain('6.6.6.6, 203.0.113.9')).toBe('203.0.113.9')
    expect(chain('7.7.7.7, 203.0.113.9')).toBe('203.0.113.9')
  })

  it('looks further back when it is told there is a CDN in front as well', () => {
    vi.stubEnv('TRUSTED_PROXIES', '2')

    expect(chain('6.6.6.6, 203.0.113.9, 172.68.1.1')).toBe('203.0.113.9')
    // Fewer entries than announced: the oldest is all there is.
    expect(chain('203.0.113.9')).toBe('203.0.113.9')
  })

  it.each(['', '0', '-1', '1.5', 'dos'])('counts one proxy when the setting says "%s"', (value) => {
    vi.stubEnv('TRUSTED_PROXIES', value)

    expect(chain('6.6.6.6, 203.0.113.9')).toBe('203.0.113.9')
  })

  it('trims the spaces a proxy leaves around the addresses', () => {
    expect(requestIp(new Headers({ 'x-forwarded-for': ' 70.41.3.18 ,  10.0.0.1  ' }))).toBe('10.0.0.1')
    expect(requestIp(new Headers({ 'x-real-ip': '  10.0.0.2  ' }))).toBe('10.0.0.2')
  })

  it('ignores an empty forwarded header instead of counting everyone as one visitor', () => {
    expect(requestIp(new Headers({ 'x-forwarded-for': '', 'x-real-ip': '10.0.0.3' }))).toBe(
      '10.0.0.3',
    )
    // Nothing but separators is the same situation, one comma later.
    expect(requestIp(new Headers({ 'x-forwarded-for': ' , ', 'x-real-ip': '10.0.0.3' }))).toBe(
      '10.0.0.3',
    )
    expect(chain('10.0.0.1, ')).toBe('10.0.0.1')
  })

  it('falls back to x-real-ip, and to nothing at all in local development', () => {
    expect(requestIp(new Headers({ 'x-real-ip': '10.0.0.2' }))).toBe('10.0.0.2')
    // No header means no one to count: the per-IP brake is skipped and the global ceiling
    // still stands. Refusing everything here would break development.
    expect(requestIp(new Headers())).toBeNull()
  })
})

describe('global ceiling', () => {
  it('trips at the cap, not before', () => {
    expect(exceedsGlobalCeiling(MAX_GLOBAL - 1)).toBe(false)
    expect(exceedsGlobalCeiling(MAX_GLOBAL)).toBe(true)
  })

  it('counts backwards from now', () => {
    const now = Date.parse('2027-01-01T12:00:00.000Z')

    expect(countSince(now).toISOString()).toBe('2027-01-01T11:00:00.000Z')
  })
})
