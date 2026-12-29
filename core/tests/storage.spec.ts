import { describe, expect, it } from 'vitest'
import { isAddress, objectUrl, storageSettings, storedKey } from '../src/lib/storage.js'

const S3 = {
  S3_BUCKET: 'fotos',
  S3_REGION: 'eu-west-1',
  S3_ACCESS_KEY_ID: 'id',
  S3_SECRET_ACCESS_KEY: 'secreto',
}

describe('where the images live', () => {
  it('is the local disk when nobody says otherwise', () => {
    expect(storageSettings({})).toEqual({ kind: 'disk' })
    expect(storageSettings({ BLOB_READ_WRITE_TOKEN: '' })).toEqual({ kind: 'disk' })
  })

  it('is Vercel Blob with its token', () => {
    expect(storageSettings({ BLOB_READ_WRITE_TOKEN: 't' })).toEqual({ kind: 'blob', token: 't' })
  })

  it('is the bucket someone wrote, even with a Blob token still around', () => {
    expect(storageSettings({ ...S3, BLOB_READ_WRITE_TOKEN: 't' })).toEqual({
      kind: 's3',
      bucket: 'fotos',
      region: 'eu-west-1',
      accessKeyId: 'id',
      secretAccessKey: 'secreto',
      endpoint: null,
      publicUrl: null,
    })
  })

  it('takes the addresses without their trailing slashes', () => {
    expect(
      storageSettings({ ...S3, S3_ENDPOINT: 'https://s3.example.com/', S3_PUBLIC_URL: 'https://cdn.example.com//' }),
    ).toMatchObject({ endpoint: 'https://s3.example.com', publicUrl: 'https://cdn.example.com' })
    expect(storageSettings({ ...S3, S3_PUBLIC_URL: 'https://a.example.com/x/y' })).toMatchObject({
      publicUrl: 'https://a.example.com/x/y',
    })
  })

  it.each(Object.keys(S3))('refuses to start with %s missing, instead of using the disk', (name) => {
    expect(() => storageSettings({ ...S3, [name]: '' })).toThrow(
      `Faltan datos del almacén de imágenes S3: ${name}.`,
    )
  })

  it('names everything that is missing at once', () => {
    expect(() => storageSettings({ S3_BUCKET: 'fotos', S3_REGION: 'x' })).toThrow(
      'S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY.',
    )
  })

  it('reads the real environment when it is not given one', () => {
    process.env.BLOB_READ_WRITE_TOKEN = 'real'
    expect(storageSettings()).toEqual({ kind: 'blob', token: 'real' })
    delete process.env.BLOB_READ_WRITE_TOKEN
  })
})

describe('keys and addresses', () => {
  it('builds the key from whatever parts the document has', () => {
    expect(storedKey({ filename: 'a.webp' })).toBe('a.webp')
    expect(storedKey({ filename: 'a.webp', prefix: '', _objectKey: null })).toBe('a.webp')
    expect(storedKey({ filename: 'a.webp', prefix: 'web', _objectKey: 'uuid' })).toBe('web/uuid/a.webp')
  })

  it('escapes each segment, but not the slashes between them', () => {
    expect(objectUrl('https://cdn.example.com', 'web/Mi foto #2.webp')).toBe(
      'https://cdn.example.com/web/Mi%20foto%20%232.webp',
    )
  })

  it('tells an old address from a key', () => {
    expect(isAddress('https://x.example.com/originales/a.webp')).toBe(true)
    expect(isAddress('http://localhost/a.webp')).toBe(true)
    expect(isAddress('originales/a.webp')).toBe(false)
    expect(isAddress('originales/https://a.webp')).toBe(false)
  })
})
