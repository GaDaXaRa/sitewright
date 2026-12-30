import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { diskStore } from '@/lib/imageStore'

let parent: string
let root: string

beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'images-'))
  root = path.join(parent, 'media')
})
afterEach(() => rm(parent, { recursive: true }))

it('keeps the untouched copy in its own folder and reads it back', async () => {
  const store = diskStore(root)
  await store.write('originales/foto.jpg', Buffer.from('original'))

  expect(await readFile(path.join(root, 'originales/foto.jpg'), 'utf8')).toBe('original')
  expect((await store.read('originales/foto.jpg')).toString()).toBe('original')
})

it('deletes a file, and does not mind when it is already gone', async () => {
  const store = diskStore(root)
  await store.write('foto.jpg', Buffer.from('x'))

  await store.remove!('foto.jpg')
  await store.remove!('foto.jpg')
  await expect(readFile(path.join(root, 'foto.jpg'))).rejects.toThrow('ENOENT')
})

// `originalUrl` is a field: whoever is signed in can write any path into it.
it.each(['../secreto', 'originales/../../secreto', '/etc/hosts', '.'])(
  'refuses to leave the image folder: %s',
  async (key) => {
    await writeFile(path.join(parent, 'secreto'), 'no')
    const store = diskStore(root)

    await expect(async () => store.read(key)).rejects.toThrow('outside the image folder')
    await expect(async () => store.write(key, Buffer.from('x'))).rejects.toThrow('outside the image folder')
    await expect(async () => store.remove!(key)).rejects.toThrow('outside the image folder')
  },
)
