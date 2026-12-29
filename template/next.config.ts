import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

/**
 * Cabeceras de seguridad para todas las respuestas.
 *
 * `Strict-Transport-Security` sólo se añade fuera de Vercel, que ya la manda
 * (`max-age=63072000`): repetirla allí daría pie a que las dos se contradigan, y no mandarla
 * en un servidor propio dejaría la web sin ella. Por http el navegador la ignora.
 *
 * Tampoco hay una CSP completa, y es una decisión, no un olvido: para restringir
 * `script-src` de verdad harían falta nonces por petición, y eso obliga a renderizar en
 * cada visita —adiós a la home estática con ISR—. Una CSP con `'unsafe-inline'`, que es la
 * alternativa, no frena el XSS que dice frenar. Lo que sí se puede fijar sin ese coste es
 * `frame-ancestors`, que es lo que protege del clickjacking: sin ella, `/admin` se puede
 * meter en un iframe de otro sitio y engañar a quien lo usa para que pulse donde no cree.
 */
const cabecerasDeSeguridad = [
  // El navegador respeta el Content-Type declarado en vez de adivinarlo: una imagen subida
  // al panel no puede acabar interpretándose como script.
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Al salir del sitio se manda el origen, nunca la ruta completa.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Además de `frame-ancestors`, las tres directivas que no necesitan nonces: sin
  // `<object>` ni `<embed>`, un `<base>` inyectado no puede desviar las rutas relativas, y
  // ningún formulario puede mandar lo que se escribe en él a otro dominio.
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
  },
  // Lo mismo para navegadores que no entienden `frame-ancestors`. `SAMEORIGIN` y no
  // `DENY` porque el propio panel enseña la web en un marco («Estilo de la web»); otro
  // dominio sigue sin poder meterla en el suyo, que es de lo que protege.
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  // La web no usa ninguna de las tres; negarlas evita que nada las pida en su nombre.
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  ...(process.env.VERCEL
    ? []
    : [{ key: 'Strict-Transport-Security', value: 'max-age=63072000' }]),
]

// Leída a mano y no con `storageSettings`: Next carga este fichero con `require`, y el
// núcleo sólo se deja importar.
const bucket = process.env.S3_PUBLIC_URL ? new URL(process.env.S3_PUBLIC_URL) : null

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: '/:path*', headers: cabecerasDeSeguridad }]
  },
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
    // De dónde se sirven las imágenes cuando no las sirve la propia web: Vercel Blob o la
    // dirección pública del almacén S3.
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.public.blob.vercel-storage.com',
      },
      ...(bucket
        ? [
            {
              protocol: bucket.protocol.slice(0, -1) as 'http' | 'https',
              hostname: bucket.hostname,
              port: bucket.port,
              pathname: `${bucket.pathname.replace(/\/+$/, '')}/**`,
            },
          ]
        : []),
    ],
  },
  // Next guarda el cuerpo de lo que pasa por `proxy.ts` y a partir de 10 MB lo recorta: la
  // foto llega rota y nadie sabe por qué. En Vercel no se nota, porque allí el tope es menor.
  experimental: { proxyClientMaxBodySize: '50mb' },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
