import path from 'node:path'
import { isAddress, storedKey } from 'sitewright-core'

/**
 * The decisions behind `npm run backup` and `npm run restore`, apart from the scripts that
 * carry them out, so they can be tested without a database.
 */

/** A row of the `media` table, with the columns as Postgres names them. */
export type MediaRow = Record<string, unknown> & { id: number | string }

/** Where a file is in the store it comes from, and where it goes inside the backup. */
export type ImageFile = { from: string; path: string; contentType?: string }

export type Manifest = {
  version: 1
  createdAt: string
  files: { path: string; bytes: number; sha256: string; contentType?: string }[]
  /** Files the database names and the store did not have. */
  missing: string[]
}

const text = (value: unknown) => (typeof value === 'string' && value ? value : null)

/** `sizes_card_filename` → `sizes_card_`; the full image has no prefix. */
const variants = (row: MediaRow) =>
  Object.keys(row)
    .filter((column) => column === 'filename' || /^sizes_.+_filename$/.test(column))
    .map((column) => column.slice(0, -'filename'.length))

const originalPath = (reference: string) =>
  isAddress(reference)
    ? decodeURIComponent(new URL(reference).pathname).replace(/^\/+/, '')
    : reference

/**
 * Every file a row points to. Inside the backup they lie flat, with the untouched copies in
 * `originales/`: the folders a store uses are its own business, and names are unique.
 */
export function imageFiles(row: MediaRow): ImageFile[] {
  const files = variants(row).flatMap((variant): ImageFile[] => {
    const filename = text(row[`${variant}filename`])
    if (!filename) return []
    return [
      {
        from: storedKey({
          filename,
          prefix: text(row.prefix),
          _objectKey: text(row._object_key),
        }),
        path: filename,
        contentType: text(row[`${variant}mime_type`]) ?? undefined,
      },
    ]
  })
  const original = text(row.original_url)
  return original ? [...files, { from: original, path: originalPath(original) }] : files
}

/**
 * What changes in a row when its files move: every address goes back to being the site's own.
 * A store with public addresses writes them again as it reads; any other leaves what it
 * finds, and that was the address of a store the site no longer uses.
 */
export function movedRow(row: MediaRow): Record<string, string | null> {
  const changes: Record<string, string | null> = {}
  for (const variant of variants(row)) {
    const filename = text(row[`${variant}filename`])
    if (filename) changes[`${variant}url`] = `/api/media/file/${encodeURIComponent(filename)}`
  }
  const original = text(row.original_url)
  if (original) changes.original_url = originalPath(original)
  if ('prefix' in row) changes.prefix = ''
  if ('_object_key' in row) changes._object_key = null
  return changes
}

/**
 * The connection as the variables Postgres' own tools read. As an argument, the password
 * would be in plain sight of anyone who lists the processes of the machine.
 */
export function postgresEnv(databaseUrl: string): Record<string, string> {
  const url = new URL(databaseUrl)
  const parameter = (name: string) => url.searchParams.get(name) ?? ''
  const env = {
    // Neon's pooled address shares connections between clients, and a dump needs its own.
    PGHOST: url.hostname.replace(/-pooler(\..+\.neon\.tech)$/, '$1'),
    PGPORT: url.port,
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    PGSSLMODE: parameter('sslmode'),
    PGCHANNELBINDING: parameter('channel_binding'),
  }
  return Object.fromEntries(Object.entries(env).filter(([, value]) => value))
}

/** The backups to delete so that only the newest `keep` remain. Names are dates, so they sort. */
export function expired(folders: string[], keep: number): string[] {
  const backups = folders.filter((name) => /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d$/.test(name)).sort()
  return keep > 0 ? backups.slice(0, -keep) : []
}

export const folderName = (now: Date) => now.toISOString().slice(0, 19).replaceAll(':', '-')

export const DUMP = 'database.dump'
export const MANIFEST = 'manifest.json'
export const IMAGES = 'media'
export const BACKUPS = path.resolve(process.cwd(), 'copias')
