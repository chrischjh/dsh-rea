// Duplicate `rea` MCP registrations.
//
// `rea setup --client dsh` writes its own row (`rea-mcp`) into
// `$DSH_HOME/cordis.patch.yml`, and that layer applies on top of every bundle.
// Two rows with the same `serverName` cannot both load, so a bundle-owned
// registration must report a setup-owned one instead of silently colliding.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { MCP_ROW_ID, SERVER_NAME } from './constants.js'

const ROW_START = /^\s{0,}[-]\s+id:\s*['"]?([^\s'"]+)/

/** Patch files that can carry a second `rea` row for this profile. */
export function patchFiles({ home = process.env.DSH_HOME, profileDir = process.env.DSH_PROFILE_DIR } = {}) {
  const files = []
  if (typeof home === 'string' && home !== '') files.push({ path: join(home, 'cordis.patch.yml'), layer: 'home' })
  if (typeof profileDir === 'string' && profileDir !== '') files.push({ path: join(profileDir, 'cordis.patch.yml'), layer: 'profile' })
  return files
}

/**
 * Rows other than this bundle's own that claim `serverName: rea`.
 * The scan is deliberately shallow: patch files are hand-edited YAML and a
 * full parse would have to interpret Loader expressions to stay honest.
 * @returns {{path: string, layer: string, ids: string[]}[]}
 */
export function scanRegistrationConflicts(files = patchFiles()) {
  const conflicts = []
  for (const file of files) {
    if (existsSync(file.path) === false) continue
    let text
    try {
      text = readFileSync(file.path, 'utf8')
    } catch {
      continue
    }
    const ids = conflictingIds(text)
    if (ids.length > 0) conflicts.push({ ...file, ids })
  }
  return conflicts
}

function conflictingIds(text) {
  const ids = []
  let currentId
  for (const line of text.split(/\r?\n/)) {
    const start = line.match(ROW_START)
    if (start !== null) {
      currentId = start[1]
      continue
    }
    if (currentId === undefined) continue
    const serverName = line.match(/^\s+serverName:\s*['"]?([^\s'"]+)/)
    if (serverName === null) continue
    if (serverName[1] !== SERVER_NAME) continue
    if (currentId !== MCP_ROW_ID) ids.push(currentId)
  }
  return ids
}
