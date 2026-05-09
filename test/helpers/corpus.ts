import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const TEST_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export const BUILTIN_CORPUS_DIR = path.join(TEST_ROOT, 'corpus', 'builtin')

export const BUILTIN_CORPUS_SKIP_REASON =
  `optional builtin corpus not found at ${BUILTIN_CORPUS_DIR}`

export function hasBuiltinCorpus(): boolean {
  return fs.existsSync(BUILTIN_CORPUS_DIR)
}
