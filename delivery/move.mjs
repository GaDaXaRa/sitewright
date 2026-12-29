#!/usr/bin/env node
// La mudanza entera, con contenedores: una web que vive «en Vercel» —su base en un sitio y
// sus fotos en Blob— se copia desde un servidor nuevo, se restaura allí y se comprueba que
// es la misma web y que nada suyo mira ya hacia atrás.
//
// Existe porque lo que se le entrega a un cliente sólo se usa el día que se va, y ese día no
// hay nadie que lo arregle. Blob es de mentira —un Caddy que responde por su nombre—, pero lo
// que se ejecuta es lo mismo que ejecutará esa persona.
//
//   npm run test:delivery               hace falta Docker; tarda un par de minutos
//   npm run test:delivery -- --keep     deja los contenedores para mirarlos
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:https'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
// Fuera de la fábrica, que es donde el generador acepta escribir, y dentro de la carpeta
// personal, que es lo que las máquinas virtuales de Docker en un Mac alcanzan a ver.
const work = join(homedir(), '.cache/sitewright-delivery')
const sharp = createRequire(join(root, 'template/package.json'))('sharp')
const run = promisify(execFile)

// Los certificados de `localhost` los firma cada Caddy por su cuenta.
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
process.removeAllListeners('warning')

const keep = process.argv.includes('--keep')
const secret = () => randomBytes(16).toString('hex')
const started = Date.now()
const step = (what) => console.log(`${String(Math.round((Date.now() - started) / 1000)).padStart(4)}s  ${what}`)

async function sh(cwd, command, args, env = {}) {
  try {
    const { stdout, stderr } = await run(command, args, {
      cwd,
      env: { ...process.env, ...env },
      maxBuffer: 1e8,
    })
    return stdout + stderr
  } catch (err) {
    err.message += `\n${err.stdout ?? ''}${err.stderr ?? ''}`
    throw err
  }
}

const backupsOf = (site) => readdirSync(join(site.dir, 'copias')).filter((name) => /^\d/.test(name))

/** Un servidor: su carpeta con la web y sus contenedores. */
function server(name, port) {
  const dir = join(work, name)
  const project = `sitewright-${name}`
  const base = `https://localhost:${port}`
  const compose = (...args) => sh(dir, 'docker', ['compose', '-p', project, ...args])
  return {
    name,
    dir,
    project,
    base,
    port,
    compose,
    tool: (...args) => compose('run', '--rm', '-T', 'web', ...args),
    sql: (query) => compose('exec', '-T', 'db', 'psql', '-U', 'web', '-tAc', query),
    api: async (path, { token, json, ...options } = {}) => {
      const res = await fetch(`${base}/api${path}`, {
        ...options,
        headers: {
          ...(token ? { Authorization: `JWT ${token}` } : {}),
          ...(json ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(json ? { body: JSON.stringify(json) } : {}),
      })
      return { status: res.status, body: await res.json().catch(() => null) }
    },
    page: async (path) => {
      const res = await fetch(base + path, { redirect: 'manual' })
      return { status: res.status, headers: res.headers, text: await res.text() }
    },
    file: async (path) => {
      const res = await fetch(new URL(path, base))
      assert.equal(res.status, 200, `${path} responde ${res.status}`)
      return Buffer.from(await res.arrayBuffer())
    },
  }
}

const S3 = { user: 'prueba', pass: secret() }

function prepare(target, values, override) {
  const example = readFileSync(join(target.dir, '.env.docker.example'), 'utf8')
  const env = Object.entries({
    SITE_DOMAIN: 'localhost',
    ALL_DOMAINS: 'localhost, otra.localhost',
    POSTGRES_PASSWORD: secret(),
    PAYLOAD_SECRET: secret(),
    HOSTING_PROVIDER: 'Servidores de Prueba',
    SMTP_HOST: 'mail',
    SMTP_PORT: '1025',
    EMAIL_FROM: 'web@ejemplo.test',
    ...values,
  }).reduce((text, [name, value]) => {
    const line = new RegExp(`^${name}=.*$`, 'm')
    assert.match(text, line, `${name} no está en .env.docker.example`)
    return text.replace(line, `${name}=${value}`)
  }, example)
  writeFileSync(join(target.dir, '.env'), env)
  writeFileSync(
    join(target.dir, 'compose.override.yaml'),
    `services:
  web:
    image: sitewright-delivery
  caddy:
    ports: !override ['127.0.0.1:${target.port}:443']
  mail:
    image: axllent/mailpit
    ports: ['127.0.0.1:${target.port + 100}:8025']
${override}`,
  )
}

const old = server('old', 8441)
const next = server('new', 8442)

const login = async (site, credentials) => {
  const { status, body } = await site.api('/users/login', { method: 'POST', json: credentials })
  assert.equal(status, 200, `no se puede entrar al panel de ${site.name}`)
  return body.token
}

async function checkEditing(site, token, id, original) {
  const image = async () => (await site.api(`/media/${id}`, { token })).body
  const before = await site.file((await image()).url)

  const edited = await site.api(`/media/${id}/edit/invert`, { method: 'POST', token })
  assert.equal(edited.status, 200, JSON.stringify(edited.body))
  assert.notDeepEqual(await site.file((await image()).url), before, 'invertir no ha cambiado nada')

  const undone = await site.api(`/media/${id}/restore-original`, { method: 'POST', token })
  assert.equal(undone.status, 200, JSON.stringify(undone.body))
  const { data } = await sharp(await site.file((await image()).url)).resize(1, 1).raw().toBuffer({ resolveWithObject: true })
  const expected = await sharp(original).resize(1, 1).raw().toBuffer()
  assert.ok(Math.abs(data[0] - expected[0]) < 12, 'volver al original no ha devuelto la foto')
}

async function build() {
  await sh(join(root, 'core'), 'npm', ['run', 'build'])
  await sh(join(root, 'core'), 'npm', ['pack', '--pack-destination', work])
  const pack = readdirSync(work).find((file) => file.endsWith('.tgz'))
  await sh(root, 'node', [
    'generator/generate.js',
    ...['--blueprint', 'generator/blueprints/ejemplo-completo.json'],
    ...['--out', old.dir],
    ...['--core', `file:./${pack}`],
  ])
  cpSync(join(work, pack), join(old.dir, pack))
  // El núcleo de este commit no está en el registro, así que tiene que entrar en la imagen.
  const dockerfile = readFileSync(join(old.dir, 'Dockerfile'), 'utf8')
  const patched = dockerfile.replace('package-lock.json .npmrc', 'package-lock.json .npmrc *.tgz')
  assert.notEqual(patched, dockerfile)
  writeFileSync(join(old.dir, 'Dockerfile'), patched)

  // El mismo lockfile que prueba la CI, para no instalar otra cosa.
  cpSync(join(root, 'template/package-lock.json'), join(old.dir, 'package-lock.json'))
  await sh(old.dir, 'npm', ['install', '--no-audit', '--no-fund', '--prefer-offline'])
  const none = { PAYLOAD_SECRET: 'prueba', DATABASE_URL: 'postgres://localhost:5432/ninguna' }
  await sh(old.dir, 'npm', ['run', 'migrate:create', '--', 'initial'], none)
  step('web generada; construyendo la imagen')
  await sh(old.dir, 'docker', ['build', '-t', 'sitewright-delivery', '.'])
}

async function down() {
  // La red de la nueva no se puede quitar con la base de la vieja dentro.
  await sh(root, 'docker', ['network', 'disconnect', '--force', `${next.project}_default`, `${old.project}-db-1`]).catch(() => {})
  // Por su nombre y desde cualquier carpeta: la suya puede haberse borrado ya.
  for (const { project } of [next, old]) {
    await sh(root, 'docker', ['compose', '-p', project, 'down', '--volumes', '--remove-orphans']).catch(() => {})
  }
}

async function main() {
  await down()
  rmSync(work, { recursive: true, force: true })
  mkdirSync(work, { recursive: true })
  await build()
  cpSync(old.dir, next.dir, { recursive: true, filter: (src) => !src.includes('node_modules') })

  prepare(old, {}, '')
  prepare(
    next,
    {
      S3_BUCKET: 'fotos',
      S3_REGION: 'us-east-1',
      S3_ACCESS_KEY_ID: S3.user,
      S3_SECRET_ACCESS_KEY: S3.pass,
      S3_ENDPOINT: 'http://s3:9000',
    },
    `  s3:
    image: rustfs/rustfs
    environment: { RUSTFS_ACCESS_KEY: ${S3.user}, RUSTFS_SECRET_KEY: ${S3.pass} }
  # Responde por el almacén de Vercel, con las fotos que tenía la web vieja.
  blob:
    image: caddy:2-alpine
    volumes: ['./blob:/srv:ro', './blob.Caddyfile:/etc/caddy/Caddyfile:ro']
    networks: { default: { aliases: [abc.public.blob.vercel-storage.com] } }
`,
  )
  mkdirSync(join(next.dir, 'blob'))
  writeFileSync(
    join(next.dir, 'blob.Caddyfile'),
    'https://abc.public.blob.vercel-storage.com {\n\ttls internal\n\troot * /srv\n\tfile_server\n}\n',
  )

  step('imagen lista; arrancando los dos servidores')
  const up = (site) => site.compose('up', '-d', '--wait', '--wait-timeout', '120')
  await Promise.all([up(old), up(next)])
  // Un almacén nuevo no trae ningún depósito: crearlo es parte de contratarlo.
  await next.tool('node', '-e', `
    const { S3Client, CreateBucketCommand } = require('@aws-sdk/client-s3')
    new S3Client({ region: 'us-east-1', endpoint: 'http://s3:9000', forcePathStyle: true,
      credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY } })
      .send(new CreateBucketCommand({ Bucket: 'fotos' }))`)

  step('una web recién nacida, en un servidor propio')
  const home = await old.page('/')
  assert.equal(home.status, 200)
  assert.ok(home.headers.get('strict-transport-security'), 'sin HSTS')
  assert.equal(home.headers.get('x-nextjs-cache'), 'HIT', 'la portada no está preparada de antemano')
  assert.match(home.text, /<link rel="canonical" href="https:\/\/localhost"/)
  for (const path of ['/admin/create-first-user', '/api/users/FIRST-REGISTER']) {
    assert.equal((await old.page(path)).status, 404, `${path} está abierta`)
  }
  const intruder = { email: 'intruso@ejemplo.test', password: secret() }
  assert.equal((await old.api('/users', { method: 'POST', json: intruder })).status, 403)
  assert.match((await old.page('/privacidad')).text, /Servidores de Prueba/)

  const redirect = await new Promise((resolve, reject) =>
    request(
      { host: '127.0.0.1', port: old.port, servername: 'otra.localhost', path: '/agenda', headers: { host: 'otra.localhost' } },
      (res) => resolve(res.resume()),
    ).on('error', reject).end(),
  )
  assert.equal(redirect.statusCode, 301)
  assert.equal(redirect.headers.location, 'https://localhost/agenda')

  step('se usa: contenido, fotos y una solicitud')
  const credentials = { email: 'duena@ejemplo.test', password: secret() }
  await old.compose('run', '--rm', '-T', '-e', `SEED_EMAIL=${credentials.email}`, '-e', `SEED_PASSWORD=${credentials.password}`, 'web', 'npm', 'run', 'seed')
  const token = await login(old, credentials)

  // Ruido, que no se comprime: hace falta que pase de los 10 MB en que Next corta un cuerpo.
  const raw = { width: 2400, height: 2000, channels: 3 }
  const noise = randomBytes(raw.width * raw.height * 3).map((value) => 150 + (value % 90))
  const photo = await sharp(noise, { raw }).png({ compressionLevel: 1 }).toBuffer()
  assert.ok(photo.length > 11e6, `la foto de prueba pesa ${photo.length}`)
  const upload = new FormData()
  upload.set('file', new Blob([photo], { type: 'image/png' }), 'Mi foto #2.png')
  upload.set('_payload', JSON.stringify({ alt: 'Una foto de prueba' }))
  const uploaded = await old.api('/media', { method: 'POST', token, body: upload })
  assert.equal(uploaded.status, 201, JSON.stringify(uploaded.body))
  const image = uploaded.body.doc
  assert.equal(image.originalUrl, `originales/${image.filename.replace(/\.\w+$/, '.png')}`)
  await checkEditing(old, token, image.id, photo)

  // Se visitan antes para que estén guardadas: lo que se mira es que un cambio las rehaga.
  await Promise.all([old.page('/icono.png'), old.page('/aviso-legal'), old.page('/agenda')])
  const tagline = `Frase escrita ${secret()}`
  const legalHolder = `Titular ${secret()}`
  await old.api('/globals/site-settings', { method: 'POST', token, json: { tagline, legalHolder, favicon: image.id } })
  assert.ok((await old.page('/')).text.includes(tagline), 'lo guardado en el panel no llega a la portada')
  assert.equal((await old.page('/icono.png')).status, 200, 'el icono recién subido no se ve')
  assert.ok((await old.page('/aviso-legal')).text.includes(legalHolder), 'el aviso legal sigue con el titular de antes')

  const enquiry = { name: 'Ana Prueba', email: 'ana@ejemplo.test', message: 'Hola', consent: true }
  assert.equal((await old.api('/requests', { method: 'POST', json: enquiry })).status, 201)
  const inbox = await (await fetch(`http://127.0.0.1:${old.port + 100}/api/v1/messages`)).json()
  const recipients = inbox.messages.flatMap(({ To }) => To.map(({ Address }) => Address)).sort()
  assert.deepEqual(recipients, ['ana@ejemplo.test', 'hola@once.example'])
  assert.ok(inbox.messages.every(({ From }) => From.Address === 'web@ejemplo.test'))

  step('copiar, perder y recuperar en el mismo servidor')
  const media = async (site, session) => (await site.api('/media?limit=100&depth=0', { token: session })).body.docs
  const [saved] = await media(old, token)
  const photoInOld = await old.file(saved.url)
  assert.match(await old.tool('npm', 'run', 'backup'), /Copia guardada/)
  const [copy] = backupsOf(old)
  await old.api(`/media/${image.id}`, { method: 'DELETE', token })
  assert.equal((await old.api(`/media/${image.id}`, { token })).status, 404)
  await assert.rejects(old.tool('npm', 'run', 'restore', '--', `copias/${copy}`), /ya tiene usuarios/)
  await old.tool('npm', 'run', 'restore', '--', `copias/${copy}`, '--replace')
  assert.equal(backupsOf(old).length, 2, 'no ha guardado lo que iba a borrar')
  const [recovered] = await media(old, token)
  assert.equal(recovered.filename, saved.filename)
  assert.deepEqual(await old.file(recovered.url), photoInOld)

  step('la web vieja pasa a vivir «en Vercel»: sus fotos, sólo en Blob')
  await old.compose('cp', 'web:/app/media/.', join(next.dir, 'blob'))
  const blob = 'https://abc.public.blob.vercel-storage.com/'
  const encoded = (column) => `replace(replace(${column}, ' ', '%20'), '#', '%23')`
  await old.sql(`update media set url = '${blob}' || ${encoded('filename')},
    original_url = '${blob}' || ${encoded('original_url')},
    sizes_card_url = '${blob}' || ${encoded('sizes_card_filename')}`)
  await sh(root, 'docker', ['network', 'connect', '--alias', 'old-db', `${next.project}_default`, `${old.project}-db-1`])
  const password = readFileSync(join(old.dir, '.env'), 'utf8').match(/^POSTGRES_PASSWORD=(.*)$/m)[1]
  writeFileSync(
    join(next.dir, 'copias/vieja.env'),
    `DATABASE_URL=postgres://web:${password}@old-db:5432/web\nBLOB_READ_WRITE_TOKEN=vercel_blob_rw_abc_prueba\n`,
  )

  step('mudanza: se copia desde el servidor nuevo y se restaura en él, con las fotos en S3')
  await next.compose('run', '--rm', '-T', '-e', 'NODE_TLS_REJECT_UNAUTHORIZED=0', 'web', 'npm', 'run', 'backup', '--', '--env', 'copias/vieja.env')
  const [moved] = backupsOf(next)
  assert.deepEqual(JSON.parse(readFileSync(join(next.dir, 'copias', moved, 'manifest.json'))).missing, [])
  // La vieja se apaga antes de mirar la nueva: si algo suyo sigue mirando atrás, que se vea.
  await Promise.all([old.compose('stop'), next.compose('stop', 'blob')])
  await next.tool('npm', 'run', 'restore', '--', `copias/${moved}`)
  await next.compose('restart', 'web')
  await up(next)

  step('la web mudada es la misma')
  const session = await login(next, credentials)
  const arrived = await media(next, session)
  assert.equal(arrived.length, 1)
  assert.doesNotMatch(JSON.stringify(arrived), /vercel-storage/)
  assert.deepEqual(await next.file(arrived[0].url), photoInOld)
  assert.deepEqual((await next.api('/requests', { token: session })).body.docs.map(({ name }) => name), ['Ana Prueba'])
  const newHome = (await next.page('/')).text
  assert.ok(newHome.includes(tagline))
  assert.doesNotMatch(newHome, /vercel-storage/)
  assert.equal((await next.page('/icono.png')).status, 200)
  const resized = `/_next/image?url=${encodeURIComponent(new URL(arrived[0].url, next.base).pathname)}&w=640&q=75`
  assert.equal((await sharp(await next.file(resized)).metadata()).width, 640)
  await checkEditing(next, session, arrived[0].id, photo)

  step('y pasa su auditoría')
  // Desde la red de Caddy, donde la web responde en su dirección exacta y no en el puerto de
  // esta prueba: la auditoría mira precisamente que las dos coincidan.
  await sh(root, 'docker', [
    ...['run', '--rm', '--network', `container:${next.project}-caddy-1`],
    ...['-e', 'NODE_TLS_REJECT_UNAUTHORIZED=0', 'sitewright-delivery'],
    ...['node', 'node_modules/sitewright-core/dist/audit/cli.js', '--url', 'https://localhost'],
    ...['--css', 'src/app/(frontend)/styles.css'],
  ])
  step('todo bien')
}

try {
  await main()
} catch (err) {
  console.error(err)
  for (const site of [old, next]) {
    console.error(`\n--- ${site.name}\n${(await site.compose('logs', '--tail', '40', 'web').catch(String))}`)
  }
  process.exitCode = 1
} finally {
  if (!keep) {
    await down()
    // Más de un giga entre la imagen y la web: sin esto, unas cuantas pruebas llenan el disco.
    await sh(root, 'docker', ['image', 'rm', '--force', 'sitewright-delivery']).catch(() => {})
    rmSync(work, { recursive: true, force: true })
  }
}
