// Registration of the vendored REA skill.
//
// `skills/reverse-engineer-anything/` is copied byte-for-byte from the pinned
// `rea-agents` release (see skills.lock.json and NOTICE); the DeepSeek Harness
// specific guidance is appended here at registration time so the vendored files
// stay verifiable against upstream.

import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { REA_NODE_RANGE, SERVER_NAME, STATUS_TOOL_NAME } from './constants.js'

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/
const NESTED_VERSION = /^\s{2}version:\s*"?([^"\n]+)"?\s*$/m

/** Minimal YAML frontmatter reader for the flat fields these skills use. */
function parseFrontmatter(raw) {
  const match = raw.match(FRONTMATTER)
  if (match === undefined || match === null) return undefined
  const fields = {}
  for (const line of match[1].split(/\r?\n/)) {
    const entry = line.match(/^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/)
    if (entry === null) continue
    let value = entry[2].trim()
    const quoted = value.match(/^(["'])([\s\S]*)\1$/)
    if (quoted !== null) value = quoted[2]
    fields[entry[1]] = value
  }
  const nested = match[1].match(NESTED_VERSION)
  if (nested !== null) fields.metadataVersion = nested[1].trim()
  return fields
}

/** One skill directory as the registry accepts it, or undefined. */
export function readSkill(dir) {
  const path = join(dir, 'SKILL.md')
  if (existsSync(path) === false) return undefined
  const raw = readFileSync(path, 'utf8')
  const fields = parseFrontmatter(raw)
  if (fields === undefined) return undefined
  if (typeof fields.name !== 'string' || fields.name === '') return undefined
  if (typeof fields.description !== 'string' || fields.description === '') return undefined
  const body = raw.slice(raw.match(FRONTMATTER)[0].length)
  return { name: fields.name, description: fields.description, upstreamVersion: fields.metadataVersion, path, dir, body }
}

/** Skill directories under `root`, in name order. */
export function discoverSkills(root, log = () => {}) {
  if (existsSync(root) === false) {
    log(`skill root "${root}" does not exist; no REA skill registered`)
    return []
  }
  const skills = []
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.isDirectory() === false) continue
    const skill = readSkill(join(root, entry.name))
    if (skill === undefined) {
      log(`skill directory "${entry.name}" ignored: missing or invalid SKILL.md frontmatter`)
      continue
    }
    skills.push(skill)
  }
  return skills.sort((left, right) => left.name.localeCompare(right.name))
}

/**
 * Report vendored files that no longer match skills.lock.json.
 * Informational only: a drifted copy still registers, but the agent is told.
 */
export function skillLockDrift(root, lockPath) {
  if (lockPath === undefined || lockPath === null) return undefined
  if (existsSync(lockPath) === false) return ['skills.lock.json (missing)']
  let lock
  try {
    lock = JSON.parse(readFileSync(lockPath, 'utf8'))
  } catch {
    return undefined
  }
  const drifted = []
  for (const [relative, expected] of Object.entries(lock.files ?? {})) {
    const path = join(root, lock.skill ?? '', relative)
    try {
      const digest = createHash('sha256').update(readFileSync(path)).digest('hex')
      if (digest !== expected) drifted.push(relative)
    } catch {
      drifted.push(relative)
    }
  }
  return drifted.length === 0 ? undefined : drifted
}

/** DeepSeek Harness specific guidance; kept short because the skill is long. */
export function addendumFor(skill) {
  const lines = [
    '',
    '---',
    '',
    '## In DeepSeek Harness (dsh-rea bundle)',
    '',
    `- The MCP server this bundle configures is named \`${SERVER_NAME}\`, so every tool is \`mcp__${SERVER_NAME}__<tool>\` (for example \`mcp__${SERVER_NAME}__binary_session\`, \`mcp__${SERVER_NAME}__open_binary\`, \`mcp__${SERVER_NAME}__procedure_pseudo_code\`). A full catalog advertises about 263 tools; the row can advertise fewer tool families through \`REA_MCP_TOOL_FAMILIES\` in its environment. Use \`binary_session\` for the live catalog identity and availability instead of assuming a tool exists.`,
    `- This registration is owned by the \`dsh-rea\` bundle, not by \`rea setup\`. If tools are missing, call the read-only \`${STATUS_TOOL_NAME}\` tool from this bundle first; do not run \`rea setup --client dsh\`, which would add a second \`${SERVER_NAME}\` row and fail as a duplicate server name.`,
    `- REA itself needs Node.js ${REA_NODE_RANGE}; the bundle's stdio launcher re-executes REA under a supported release and reports the exact stop reason on stderr. \`${STATUS_TOOL_NAME}\` shows found releases, the REA install it uses, and the provider readiness from \`rea doctor\`.`,
    '- Deep analysis (native pseudocode, call graphs) needs a provider (Hopper, Ghidra, IDA or Kuna); static JavaScript/.NET, artifact and application tools work without one. Never install or upgrade unrelated software to repair a provider; report the missing engine instead.',
  ]
  return `${lines.join('\n')}\n`
}

/** Registration input for one skill as `ctx.skills.register` expects it. */
export function registrationFor(skill) {
  const metadata = { upstream: 'morluto/rea skills/reverse-engineer-anything' }
  if (skill.upstreamVersion !== undefined) metadata.upstreamVersion = skill.upstreamVersion
  return {
    name: skill.name,
    description: skill.description,
    content: skill.body.trimEnd() + addendumFor(skill),
    source: 'bundled',
    provider: 'dsh-rea',
    path: skill.path,
    resourceBase: { kind: 'directory', path: skill.dir },
    metadata,
  }
}

/**
 * Register the vendored REA skills on `ctx.skills`.
 * @returns the effect factory for `ctx.effect`, or undefined when ctx.skills is unavailable
 */
export function registerSkillsEffect(ctx, { root, lockPath, log = () => {}, selection } = {}) {
  const skills = ctx.get('skills')
  if (skills === undefined || typeof skills.register !== 'function') return undefined
  const drift = skillLockDrift(root, lockPath)
  if (drift !== undefined) log(`vendored skill files differ from skills.lock.json: ${drift.join(', ')}`)
  const discovered = discoverSkills(root, log)
  const selected = Array.isArray(selection) ? discovered.filter((skill) => selection.includes(skill.name)) : discovered
  return () => selected.map((skill) => skills.register(registrationFor(skill)))
}
