import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import pg from 'pg'
import { isAddress, storageSettings, type ObjectStore } from 'sitewright-core'
import {
  BACKUPS,
  DUMP,
  IMAGES,
  MANIFEST,
  expired,
  folderName,
  imageFiles,
  movedRow,
  postgresEnv,
  type ImageFile,
  type Manifest,
  type MediaRow,
} from '../../src/lib/backup'
import { diskStore, openStore } from '../../src/lib/imageStore'

type Env = Record<string, string | undefined>

const stop: (why: string) => never = (why) => {
  console.error(`\n  ${why}\n`)
  process.exit(1)
}

const sha256 = (contents: Buffer) => createHash('sha256').update(contents).digest('hex')

function databaseUrl(env: Env): string {
  return env.DATABASE_URL || stop('Falta DATABASE_URL: no se sabe qué base de datos.')
}

/** Runs one of Postgres' own tools, with the password out of the command line. */
function postgres(tool: string, args: string[], env: Env, input?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(tool, args, { env: { ...process.env, ...postgresEnv(databaseUrl(env)) } })
    const output: Buffer[] = []
    const errors: Buffer[] = []
    child.stdout.on('data', (chunk) => output.push(chunk))
    child.stderr.on('data', (chunk) => errors.push(chunk))
    child.on('error', (err: NodeJS.ErrnoException) =>
      reject(
        err.code === 'ENOENT'
          ? new Error(
              `No está ${tool}, que viene con PostgreSQL. En la imagen de la web sí:  docker compose run --rm web npm run …`,
            )
          : err,
      ),
    )
    // `psql` closes its input at the first error; what matters is the message it leaves.
    child.stdin.on('error', () => {})
    child.stdin.end(input)
    child.on('close', (code) =>
      code === 0
        ? resolve(Buffer.concat(output).toString('utf8'))
        : reject(new Error(`${tool}: ${Buffer.concat(errors).toString('utf8').trim()}`)),
    )
  })
}

async function withDatabase<T>(env: Env, work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: databaseUrl(env) })
  await client.connect()
  try {
    return await work(client)
  } finally {
    await client.end()
  }
}

const exists = async (client: pg.Client, table: string) =>
  (await client.query('select to_regclass($1) as found', [`public.${table}`])).rows[0].found !== null

/** Whether someone already works in this site. Freshly migrated, or never started, nobody does. */
export const hasUsers = (env: Env) =>
  withDatabase(env, async (client) =>
    (await exists(client, 'users'))
      ? (await client.query('select 1 from users limit 1')).rowCount !== 0
      : false,
  )

/** A few at a time: one by one takes forever, and all at once a store turns you away. */
async function eachImage<T>(items: T[], work: (item: T) => Promise<void>) {
  const queue = [...items]
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item)
    }),
  )
}

async function readImage(store: ObjectStore, { from }: ImageFile): Promise<Buffer> {
  if (!isAddress(from)) return store.read(from)
  const res = await fetch(from)
  if (!res.ok) throw new Error(`responde ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

async function persistently<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work()
    } catch (err) {
      if (attempt === 3) throw err
      await wait(attempt * 500)
    }
  }
}

export async function createBackup(env: Env, { keep = 0 } = {}): Promise<Manifest> {
  const name = folderName(new Date())
  const folder = path.join(BACKUPS, name)
  // It gets its name when it is finished, so a folder with a date is always a whole backup.
  const draft = path.join(BACKUPS, `.${name}`)
  // Whoever else uses the server has no business reading it: it holds people's messages.
  await mkdir(draft, { recursive: true, mode: 0o700 })

  try {
    await postgres(
      'pg_dump',
      ['--format=custom', '--schema=public', '--no-owner', '--no-privileges', '--file', path.join(draft, DUMP)],
      env,
    )

    const rows = await withDatabase(env, async (client) =>
      (await exists(client, 'media'))
        ? (await client.query<MediaRow>('select * from media order by id')).rows
        : [],
    )
    const source = openStore(storageSettings(env))
    const target = diskStore(path.join(draft, IMAGES))
    const dump = await readFile(path.join(draft, DUMP))
    const manifest: Manifest = {
      version: 1,
      createdAt: new Date().toISOString(),
      files: [{ path: DUMP, bytes: dump.length, sha256: sha256(dump) }],
      missing: [],
    }

    await eachImage(rows.flatMap(imageFiles), async (file) => {
      try {
        const contents = await persistently(() => readImage(source, file))
        await target.write(file.path, contents)
        manifest.files.push({
          path: `${IMAGES}/${file.path}`,
          bytes: contents.length,
          sha256: sha256(contents),
          contentType: file.contentType,
        })
      } catch (err) {
        manifest.missing.push(file.path)
        console.error(`  no se pudo leer ${file.from}: ${err instanceof Error ? err.message : err}`)
      }
    })

    await writeFile(path.join(draft, MANIFEST), JSON.stringify(manifest, null, 2) + '\n')
    await rename(draft, folder)

    const megabytes = manifest.files.reduce((sum, { bytes }) => sum + bytes, 0) / 1024 / 1024
    console.log(`
  Copia guardada en copias/${name}: la base de datos y ${manifest.files.length - 1} ficheros de imagen (${megabytes.toFixed(1)} MB).`)
    if (manifest.missing.length) {
      console.log(`  INCOMPLETA: faltan ${manifest.missing.length} ficheros que la base de datos nombra. Están en ${MANIFEST}.`)
    }
    console.log('  Dentro hay datos personales: guárdala como guardarías la propia web.\n')

    // Only after a good one: a run of failed copies must not eat the ones that worked.
    if (!manifest.missing.length) {
      for (const old of expired(await readdir(BACKUPS), keep)) {
        await rm(path.join(BACKUPS, old), { recursive: true })
        console.log(`  Borrada la copia antigua ${old}.`)
      }
    }
    return manifest
  } catch (err) {
    await rm(draft, { recursive: true, force: true })
    return stop(`No se ha hecho la copia. ${err instanceof Error ? err.message : err}`)
  }
}

export async function restoreBackup(folder: string, env: Env): Promise<void> {
  if (!existsSync(path.join(folder, MANIFEST))) stop(`${folder} no es una copia: no tiene ${MANIFEST}.`)
  const manifest: Manifest = JSON.parse(await readFile(path.join(folder, MANIFEST), 'utf8'))
  const images = manifest.files.filter((file) => file.path !== DUMP)

  // All of it before touching anything: half a restore is worse than none.
  await eachImage(manifest.files, async (file) => {
    const contents = await readFile(path.join(folder, file.path)).catch(() => null)
    if (!contents || sha256(contents) !== file.sha256) {
      stop(`La copia está dañada: ${file.path} no es el que se guardó. No se ha tocado nada.`)
    }
  })

  try {
    const source = diskStore(path.join(folder, IMAGES))
    const target = openStore(storageSettings(env))
    await eachImage(images, async (file) => {
      const key = file.path.slice(IMAGES.length + 1)
      const contents = await source.read(key)
      await persistently(() => target.write(key, contents, file.contentType))
    })

    const sql = await postgres(
      'pg_restore',
      ['--schema=public', '--no-owner', '--no-privileges', '--file=-', path.join(folder, DUMP)],
      env,
    )
    // One transaction: if any of it fails, the database stays as it was.
    await postgres(
      'psql',
      ['--no-psqlrc', '--quiet', '--single-transaction', '--set=ON_ERROR_STOP=1', '--file=-'],
      env,
      'drop schema if exists public cascade;\ncreate schema public;\n' +
        // Written by newer clients for their own server; an older one does not know it.
        sql.replace(/^SET transaction_timeout = 0;$/m, ''),
    )

    const devMark = await withDatabase(env, async (client) => {
      if (await exists(client, 'media')) {
        await client.query('begin')
        for (const row of (await client.query<MediaRow>('select * from media')).rows) {
          const changes = Object.entries(movedRow(row))
          if (!changes.length) continue
          const set = changes.map(([column], i) => `${pg.escapeIdentifier(column)} = $${i + 2}`)
          await client.query(`update media set ${set.join(', ')} where id = $1`, [
            row.id,
            ...changes.map(([, value]) => value),
          ])
        }
        await client.query('commit')
      }
      return (
        (await exists(client, 'payload_migrations')) &&
        (await client.query('select 1 from payload_migrations where batch = -1')).rowCount !== 0
      )
    })

    console.log(`
  Restaurada la copia del ${manifest.createdAt.slice(0, 10)}: la base de datos y ${images.length} ficheros de imagen.`)
    if (manifest.missing.length) {
      console.log(`  La copia ya venía sin ${manifest.missing.length} ficheros; están en su ${MANIFEST}.`)
    }
    if (devMark) {
      console.log(`
  Esta base se usó alguna vez en modo desarrollo, y con esa marca las migraciones se paran a
  preguntar. Se quita con:  node scripts/fix-prod-migration.mjs`)
    }
    console.log(`
  Falta reiniciar la web para que rehaga sus páginas:  docker compose restart web\n`)
  } catch (err) {
    stop(`No se ha restaurado la base de datos. ${err instanceof Error ? err.message : err}`)
  }
}
