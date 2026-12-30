import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3'
import { del, put } from '@vercel/blob'
import { objectUrl, storageSettings, type ObjectStore, type StorageSettings } from 'sitewright-core'

type S3Settings = Extract<StorageSettings, { kind: 's3' }>

/** The same folder Payload writes to when there is no store: its default, the collection's slug. */
const MEDIA_DIR = path.resolve(process.cwd(), 'media')

export const s3ClientConfig = (s3: S3Settings): S3ClientConfig => ({
  region: s3.region,
  credentials: { accessKeyId: s3.accessKeyId, secretAccessKey: s3.secretAccessKey },
  // Only Amazon resolves a bucket as a subdomain everywhere; the rest want it in the path.
  ...(s3.endpoint ? { endpoint: s3.endpoint, forcePathStyle: true } : {}),
})

export function diskStore(root = MEDIA_DIR): ObjectStore {
  // Whoever is signed in can write `originalUrl` through the API, and it ends up here.
  const locate = (key: string) => {
    const file = path.resolve(root, key)
    if (!file.startsWith(root + path.sep)) throw new Error(`"${key}" is outside the image folder`)
    return file
  }
  return {
    read: (key) => readFile(locate(key)),
    write: async (key, contents) => {
      const file = locate(key)
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, contents)
    },
    remove: (key) => rm(locate(key), { force: true }),
  }
}

function s3Store(s3: S3Settings): ObjectStore {
  const client = new S3Client(s3ClientConfig(s3))
  return {
    read: async (Key) => {
      const { Body } = await client.send(new GetObjectCommand({ Bucket: s3.bucket, Key }))
      if (!Body) throw new Error(`"${Key}" is empty`)
      return Buffer.from(await Body.transformToByteArray())
    },
    write: async (Key, Body, ContentType) => {
      await client.send(new PutObjectCommand({ Bucket: s3.bucket, Key, Body, ContentType }))
    },
    remove: async (Key) => {
      await client.send(new DeleteObjectCommand({ Bucket: s3.bucket, Key }))
    },
  }
}

function blobStore(token: string): ObjectStore {
  const storeId = token.split('_')[3]?.toLowerCase()
  return {
    read: async (key) => {
      // Blob serves a year of cache under a name that a crop reuses: without the query, this
      // could read the image from before the edit.
      const url = objectUrl(`https://${storeId}.public.blob.vercel-storage.com`, key)
      const res = await fetch(`${url}?v=${Date.now()}`, { cache: 'no-store' })
      if (!res.ok) throw new Error(`"${key}" does not respond (${res.status})`)
      return Buffer.from(await res.arrayBuffer())
    },
    write: async (key, contents, contentType) => {
      await put(key, contents, {
        access: 'public',
        token,
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType,
      })
    },
    remove: (key) => del(key, { token }),
  }
}

export function openStore(settings: StorageSettings): ObjectStore {
  if (settings.kind === 's3') return s3Store(settings)
  if (settings.kind === 'blob') return blobStore(settings.token)
  return diskStore()
}

export const storage = storageSettings()
export const imageStore = openStore(storage)
