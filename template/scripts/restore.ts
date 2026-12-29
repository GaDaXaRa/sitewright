import './lib/env'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { hasUsers, createBackup, restoreBackup } from './lib/copy'

/**
 * Puts a backup into this site: its database and its image store, whichever they are.
 *
 *   npm run restore -- copias/2026-12-29T18-05-09
 *
 * If the site is already in use it refuses, unless told `--replace`; and then it makes a copy
 * of what is there first, because after this it is gone.
 */
const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  options: { replace: { type: 'boolean' } },
  allowPositionals: true,
})

const [folder] = positionals
if (!folder) {
  console.error('\n  Falta decir qué copia:  npm run restore -- copias/<fecha>\n')
  process.exit(1)
}

if (await hasUsers(process.env)) {
  if (!values.replace) {
    console.error(`
  Esta web ya tiene usuarios, así que está en uso. Restaurar borraría todo lo que hay en
  ella. No se ha tocado nada.

  Si es lo que quieres:  npm run restore -- ${folder} --replace
  Antes de borrar guarda una copia de lo que hay.
`)
    process.exit(1)
  }
  console.log('\n  Primero, una copia de lo que hay ahora.')
  const { missing } = await createBackup(process.env)
  if (missing.length) {
    console.error('  Esa copia ha salido incompleta, así que no se sigue. No se ha tocado nada.\n')
    process.exit(1)
  }
}

await restoreBackup(path.resolve(folder), process.env)
process.exit(0)
