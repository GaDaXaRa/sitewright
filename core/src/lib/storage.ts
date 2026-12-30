/**
 * Where the images live, read from the environment.
 *
 * Vercel Blob was the only answer, so a site that moved out either kept paying for a store
 * in someone else's account or lost its uploads on every restart. Any S3-compatible bucket
 * does the same job, and so does a disk that survives.
 */
export type StorageSettings =
  | { kind: 'disk' }
  | { kind: 'blob'; token: string }
  | {
      kind: 's3'
      bucket: string
      region: string
      accessKeyId: string
      secretAccessKey: string
      /** `null` for Amazon itself, which needs none. */
      endpoint: string | null
      /** Where visitors fetch the files. `null`: the bucket is private and the site serves them. */
      publicUrl: string | null
    }

/** Reading and writing by key. The site provides it, so the core does not carry the AWS SDK. */
export type ObjectStore = {
  read: (key: string) => Promise<Buffer>
  write: (key: string, contents: Buffer, contentType?: string) => Promise<void>
  /** Optional because a site's chassis can be older than its core. */
  remove?: (key: string) => Promise<void>
}

type Env = Record<string, string | undefined>

const REQUIRED = ['S3_BUCKET', 'S3_REGION', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const

const withoutTrailingSlash = (url: string | undefined) => url?.replace(/\/+$/, '') || null

export function storageSettings(env: Env = process.env): StorageSettings {
  const missing = REQUIRED.filter((name) => !env[name])

  // Half a configuration is a mistake, not a choice. Falling back to the disk would take the
  // uploads and lose them with the container, and nothing would say so until they were gone.
  if (missing.length && missing.length < REQUIRED.length) {
    throw new Error(`Faltan datos del almacén de imágenes S3: ${missing.join(', ')}.`)
  }

  // S3 goes first: someone wrote it by hand, while the Blob token is put there by Vercel.
  if (!missing.length) {
    return {
      kind: 's3',
      bucket: env.S3_BUCKET!,
      region: env.S3_REGION!,
      accessKeyId: env.S3_ACCESS_KEY_ID!,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY!,
      endpoint: withoutTrailingSlash(env.S3_ENDPOINT),
      publicUrl: withoutTrailingSlash(env.S3_PUBLIC_URL),
    }
  }

  return env.BLOB_READ_WRITE_TOKEN
    ? { kind: 'blob', token: env.BLOB_READ_WRITE_TOKEN }
    : { kind: 'disk' }
}

/** The key of an uploaded file: Payload may keep it under a prefix and a folder of its own. */
export function storedKey(doc: {
  filename?: string | null
  prefix?: string | null
  _objectKey?: string | null
}): string {
  return [doc.prefix, doc._objectKey, doc.filename].filter(Boolean).join('/')
}

/** The public address of a key. Each segment is escaped, because clients name files "Mi foto #2". */
export function objectUrl(base: string, key: string): string {
  return `${base}/${key.split('/').map(encodeURIComponent).join('/')}`
}

/** Copies kept before 0.20 were stored as a full address; since then, as a key. */
export const isAddress = (reference: string): boolean => /^https?:\/\//.test(reference)
