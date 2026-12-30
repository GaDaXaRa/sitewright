import { postgresAdapter } from '@payloadcms/db-postgres'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { resendAdapter } from '@payloadcms/email-resend'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { s3Storage } from '@payloadcms/storage-s3'
import { vercelBlobStorage } from '@payloadcms/storage-vercel-blob'
import { es } from '@payloadcms/translations/languages/es'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { mailSettings, objectUrl } from 'sitewright-core'
import { mediaCollection, usersCollection } from 'sitewright-core/payload'
import { mediaRevalidation } from './collections/hooks/revalidate'
import { SiteSettings } from './globals/SiteSettings'
import { site } from './site.config'
import { modules } from './site.modules'
import { imageStore, s3ClientConfig, storage } from './lib/imageStore'
import { moduleCollections } from './lib/modules'

/**
 * The tests create real bookings, and the hook that announces each one sends email.
 * Without this, every run of the suite wrote to the developer's real inbox.
 *
 * Vitest sets `NODE_ENV=test` on its own; `EMAIL_DISABLED=1` turns it off by hand where
 * that does not happen (the e2e tests boot a normal dev server).
 */
const IN_TESTS =
  process.env.NODE_ENV === 'test' ||
  Boolean(process.env.VITEST) ||
  process.env.EMAIL_DISABLED === '1'

// The two collections every site has, built by the core. Only what the client reads —
// here, the example in the alt-text help — belongs to this site.
const Users = usersCollection()
const Media = mediaCollection({
  // The example is written in the client's own words by the generator: an abstract one
  // ("una imagen del sitio") teaches nobody what a good alt text looks like. It lives in
  // site.config because this file is shared: a value written here would be the same in
  // every site, which is how the blueprint's own `altExample` ended up read by nobody.
  altExample: site.altExample,
  revalidation: mediaRevalidation,
  store: imageStore,
})

// A constant of its own because TypeScript forgets what `storage` was inside a callback.
const publicUrl = storage.kind === 's3' ? storage.publicUrl : null

const mail = IN_TESTS ? null : mailSettings()

function mailAdapter() {
  if (!mail) return undefined
  const sender = {
    defaultFromAddress: mail.from,
    defaultFromName: process.env.EMAIL_FROM_NAME || site.name,
  }
  if (mail.kind === 'resend') return resendAdapter({ ...sender, apiKey: mail.apiKey })

  const { host, port, secure, requireTLS, auth } = mail
  return nodemailerAdapter({
    ...sender,
    transportOptions: { host, port, secure, requireTLS, auth, connectionTimeout: 10_000 },
    // It would connect before the site starts, and a mail server that does not answer would
    // take the whole site down with it.
    skipVerify: true,
  })
}

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: { baseDir: path.resolve(dirname) },
    meta: { titleSuffix: `— ${site.name}` },
    components: {
      // La guía de la clienta, dentro de su propio panel: un documento aparte se queda
      // viejo el día que cambia algo y nadie vuelve a abrirlo.
      views: {
        guia: {
          Component: '@/components/admin/Guia#default',
          path: '/guia',
          meta: { title: 'Cómo se maneja esto' },
        },
        // El probador de estilos: la web real en cada estilo, y el botón para quedarse uno.
        estilo: {
          Component: '@/components/admin/Estilo#default',
          path: '/estilo',
          meta: { title: 'Estilo de la web' },
        },
      },
      afterNavLinks: ['@/components/admin/EstiloLink#default', '@/components/admin/GuiaLink#default'],
    },
  },
  // Cada módulo aporta la suya desde el manifiesto.
  collections: [Users, Media, ...moduleCollections(modules)],
  globals: [SiteSettings],
  editor: lexicalEditor(),
  // Nothing uses it: the site reads through the Local API and the panel through REST. Left
  // on, it was a second public door into every collection, and the one several of Payload's
  // access-control advisories went through.
  graphQL: { disable: true },
  // The admin panel is in Spanish: the people who use it are not developers.
  i18n: {
    supportedLanguages: { es },
    fallbackLanguage: 'es',
  },
  // Email through SMTP or Resend, whichever has its variables; with neither, Payload writes
  // the messages to the console, which is what development wants.
  //
  // **Never in the tests.** They create real bookings, and the notification hook was
  // mailing the developer's inbox on every run.
  email: mailAdapter(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  db: postgresAdapter({
    pool: { connectionString: process.env.DATABASE_URL || '' },
    // Schema changes are applied through migrations (npm run migrate:create + migrate).
    migrationDir: path.resolve(dirname, 'migrations'),
  }),
  sharp,
  plugins: [
    // Both plugins are always present, so that the schema and the importMap are the same
    // wherever the site runs; at most one of them stores. With neither, images are written
    // to the local disk.
    vercelBlobStorage({
      enabled: storage.kind === 'blob',
      // The plugin adds its own columns to `media`, but only when it is enabled — so the
      // schema had a token in production and none in CI, and `schema:check` compared the
      // migrations against a schema production does not have. With Payload 3.9x that hid a
      // real column (`_objectKey`). Payload v4 makes this the default.
      alwaysInsertFields: true,
      // The browser sends the photo straight to the store. Through the site it hits Vercel's
      // limit of 4.5 MB per request, which many phone photos exceed: the panel got a 413.
      clientUploads: true,
      collections: {
        media: {
          // Without this, every image is requested from a Payload function that goes and
          // fetches it from the store: close to a second when cold, and the panel loads
          // many at once. The photos are public — they are on the site — so there is
          // nothing for Payload's access control to protect.
          disablePayloadAccessControl: true,
        },
      },
      token: storage.kind === 'blob' ? storage.token : '',
    }),
    s3Storage({
      enabled: storage.kind === 's3',
      alwaysInsertFields: true,
      bucket: storage.kind === 's3' ? storage.bucket : '',
      config: storage.kind === 's3' ? s3ClientConfig(storage) : {},
      collections: {
        media: publicUrl
          ? {
              disablePayloadAccessControl: true,
              generateFileURL: ({ filename, prefix }) =>
                objectUrl(publicUrl, [prefix, filename].filter(Boolean).join('/')),
            }
          : // A private bucket: the site reads the files and serves them itself.
            true,
      },
    }),
  ],
})
