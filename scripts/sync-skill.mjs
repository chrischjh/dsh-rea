// Vendor REA's `reverse-engineer-anything` skill from an installed `rea-agents`
// release and write skills.lock.json.
//
//   node scripts/sync-skill.mjs /path/to/node_modules/rea-agents
//
// The skill is copied byte-for-byte so the lock hashes stay verifiable against
// upstream. DeepSeek Harness specific guidance is appended at registration time
// (lib/skills.js), never written into these files.

import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const PACKAGE = 'rea-agents'
const SKILL = 'reverse-engineer-anything'
const here = dirname(fileURLToPath(import.meta.url))
const bundleRoot = join(here, '..')

const sourcePackage = process.argv[2]
if (sourcePackage === undefined) {
  process.stderr.write('usage: node scripts/sync-skill.mjs <path-to-node_modules/rea-agents>\n')
  process.exit(2)
}

const manifest = JSON.parse(readFileSync(join(sourcePackage, 'package.json'), 'utf8'))
if (manifest.name !== PACKAGE) {
  process.stderr.write(`refusing to vendor: ${sourcePackage} is ${manifest.name}, not ${PACKAGE}\n`)
  process.exit(1)
}

const source = join(sourcePackage, 'skills', SKILL)
const destination = join(bundleRoot, 'skills', SKILL)

const files = []
for (const file of walk(source)) files.push(file)
if (files.length === 0) {
  process.stderr.write(`no skill files under ${source}\n`)
  process.exit(1)
}

const lock = { package: PACKAGE, version: manifest.version, skill: SKILL, files: {} }
for (const file of files) {
  const target = join(destination, relative(source, file))
  mkdirSync(dirname(target), { recursive: true })
  copyFileSync(file, target)
  const digest = createHash('sha256').update(readFileSync(target)).digest('hex')
  lock.files[relative(source, file).split('\\').join('/')] = digest
}

writeFileSync(join(bundleRoot, 'skills.lock.json'), `${JSON.stringify(lock, null, 2)}\n`)
process.stdout.write(`vendored ${Object.keys(lock.files).length} files from ${PACKAGE}@${manifest.version}\n`)

function walk(directory) {
  const files = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) files.push(...walk(path))
    else if (statSync(path).isFile()) files.push(path)
  }
  return files
}
