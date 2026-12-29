import { describe, expect, it } from 'vitest'
import { expired, folderName, imageFiles, movedRow, postgresEnv } from '@/lib/backup'

const BLOB = 'https://abc.public.blob.vercel-storage.com'

const row = {
  id: 7,
  alt: 'Una foto',
  filename: 'Mi foto.webp',
  mime_type: 'image/webp',
  url: `${BLOB}/Mi%20foto.webp`,
  prefix: '',
  _object_key: null,
  original_url: `${BLOB}/originales/Mi%20foto.jpg`,
  sizes_card_filename: 'Mi foto-900x600.webp',
  sizes_card_mime_type: 'image/webp',
  sizes_card_url: `${BLOB}/Mi%20foto-900x600.webp`,
  // An image smaller than the size it asks for: Payload does not generate it.
  sizes_hero_filename: null,
  sizes_hero_url: null,
}

describe('the files of an image', () => {
  it('are the image, the sizes that exist and the untouched copy', () => {
    expect(imageFiles(row)).toEqual([
      { from: 'Mi foto.webp', path: 'Mi foto.webp', contentType: 'image/webp' },
      { from: 'Mi foto-900x600.webp', path: 'Mi foto-900x600.webp', contentType: 'image/webp' },
      { from: `${BLOB}/originales/Mi%20foto.jpg`, path: 'originales/Mi foto.jpg' },
    ])
  })

  it('are looked for in the folder the store put them in, and saved without it', () => {
    const [image] = imageFiles({ id: 1, filename: 'a.webp', prefix: 'web', _object_key: 'uuid' })
    expect(image).toMatchObject({ from: 'web/uuid/a.webp', path: 'a.webp' })
  })

  it('a copy kept as a key stays as it is', () => {
    expect(imageFiles({ id: 1, original_url: 'originales/a.jpg' })).toEqual([
      { from: 'originales/a.jpg', path: 'originales/a.jpg' },
    ])
  })
})

it('after moving, no address points to the store left behind', () => {
  const changes = movedRow(row)

  expect(changes).toEqual({
    url: '/api/media/file/Mi%20foto.webp',
    sizes_card_url: '/api/media/file/Mi%20foto-900x600.webp',
    original_url: 'originales/Mi foto.jpg',
    prefix: '',
    _object_key: null,
  })
  expect(JSON.stringify({ ...row, ...changes })).not.toContain('vercel-storage')
})

describe('the connection for the Postgres tools', () => {
  it("leaves Neon's pooled address, which cannot be dumped from", () => {
    expect(
      postgresEnv(
        'postgresql://ana:cl%40ve@ep-algo-123-pooler.eu-central-1.aws.neon.tech/web?sslmode=require&channel_binding=require',
      ),
    ).toEqual({
      PGHOST: 'ep-algo-123.eu-central-1.aws.neon.tech',
      PGUSER: 'ana',
      PGPASSWORD: 'cl@ve',
      PGDATABASE: 'web',
      PGSSLMODE: 'require',
      PGCHANNELBINDING: 'require',
    })
  })

  it('touches nobody else’s address', () => {
    expect(postgresEnv('postgres://web:x@db-pooler.ejemplo.es:5433/web')).toMatchObject({
      PGHOST: 'db-pooler.ejemplo.es',
      PGPORT: '5433',
    })
  })
})

describe('old backups', () => {
  const folders = ['2026-01-03T00-00-00', '.a-medias', '2026-01-01T00-00-00', 'fotos', '2026-01-02T00-00-00']

  it('goes from the oldest, and never touches anything that is not a backup', () => {
    expect(expired(folders, 2)).toEqual(['2026-01-01T00-00-00'])
    expect(expired(folders, 5)).toEqual([])
  })

  it('keeps everything when it is not told how many', () => {
    expect(expired(folders, 0)).toEqual([])
    expect(expired(folders, Number.NaN)).toEqual([])
  })

  it('recognises the names it writes itself', () => {
    const name = folderName(new Date('2026-12-29T18:05:09.123Z'))
    expect(name).toBe('2026-12-29T18-05-09')
    expect(expired([name, '2027-01-01T00-00-00'], 1)).toEqual([name])
  })
})
