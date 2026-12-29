import './lib/env'
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { parse } from 'dotenv'
import { createBackup } from './lib/copy'

/**
 * A copy of everything that is not in the repository: the database and the images.
 *
 *   npm run backup                          this site
 *   npm run backup -- --keep 14             and delete all but the last fourteen
 *   npm run backup -- --env copias/old.env  another one, with the values in that file
 *
 * The last one is how a site leaves Vercel: it runs on the new server and reads the old one.
 */
const { values } = parseArgs({
  args: process.argv.slice(2),
  options: { env: { type: 'string' }, keep: { type: 'string' } },
})

// Only what the file says, never mixed with this machine: an S3 bucket configured here would
// win over the Blob token written there, and the copy would be of the wrong images.
const env = values.env ? parse(readFileSync(values.env)) : process.env

const { missing } = await createBackup(env, { keep: Number(values.keep ?? 0) })
process.exit(missing.length ? 1 : 0)
