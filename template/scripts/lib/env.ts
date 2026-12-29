import { loadEnv } from 'payload/node'

// Imported first of all: the modules after it read the environment as they load.
//
// These scripts do not go through `payload run`, which would have done this, because it drops
// every argument that starts with a dash. Without `--env`, a backup of the old site would have
// been one of the new, and nothing would have said so.
loadEnv()
