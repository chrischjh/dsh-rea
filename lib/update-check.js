// Update and compatibility check for REA against this bundle's contract.
//
// The bundle's contract with an REA release is concrete:
//   1. a Node.js release satisfying the release's `engines.node` must exist here;
//   2. the stdio entry is `<rea-agents>/scripts/rea.mjs` started with `mcp`;
//   3. the vendored skill is pinned to one release (skills.lock.json);
//   4. `rea doctor --json` and `rea mcp doctor --json` must exist for the
//      readiness tools.
// (2) and (4) cannot be verified without downloading the release, so they stay
// explicit assumptions with a verification step, never silent verdicts.

import { existsSync, readFileSync } from 'node:fs'
import { RuntimeInventory } from './discovery.js'
import { satisfies } from './range.js'
import { REA_NPM_NAME } from './constants.js'

export const REGISTRY_LATEST_URL = 'https://registry.npmjs.org/rea-agents/latest'
const DEFAULT_TIMEOUT_MS = 10000

/** Read the pinned upstream release from skills.lock.json. */
export function pinnedSkillVersion(lockPath, readFile = readFileSync) {
  if (typeof lockPath !== 'string' || existsSync(lockPath) === false) return undefined
  try {
    const parsed = JSON.parse(readFile(lockPath, 'utf8'))
    return typeof parsed.version === 'string' ? parsed.version : undefined
  } catch {
    return undefined
  }
}

/** Fetch the `latest` manifest; network and registry failures are reported, never guessed. */
export async function fetchLatest({ registryUrl = REGISTRY_LATEST_URL, timeoutMs = DEFAULT_TIMEOUT_MS, signal, fetchImpl = globalThis.fetch } = {}) {
  const timeout = AbortSignal.timeout(timeoutMs)
  const abort = signal === undefined ? timeout : AbortSignal.any([signal, timeout])
  try {
    const response = await fetchImpl(registryUrl, { headers: { accept: 'application/json' }, signal: abort })
    if (response.ok === false) return { ok: false, error: `registry responded HTTP ${response.status}` }
    const manifest = await response.json()
    const version = manifest?.version
    if (typeof version !== 'string') return { ok: false, error: 'registry response has no version' }
    return {
      ok: true,
      latestVersion: version,
      enginesNode: typeof manifest?.engines?.node === 'string' ? manifest.engines.node : undefined,
      tarballUrl: manifest?.dist?.tarball,
    }
  } catch (error) {
    const message = error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'registry request timed out' : error?.message ?? String(error)
    return { ok: false, error: message }
  }
}

/** Same major.minor.patch triple, so `6.10.1` and `6.10.1-beta` compare equal. */
function sameRelease(left, right) {
  return left !== undefined && right !== undefined && left.split('-')[0] === right.split('-')[0]
}

/**
 * Judge whether the latest published REA is compatible with this bundle right now.
 * @param options `{ inventory, lockPath, fetchImpl, registryUrl, timeoutMs, signal }`
 */
export async function checkReaUpdate({ inventory, lockPath, fetchImpl, registryUrl, timeoutMs, signal } = {}) {
  const registry = await fetchLatest({ registryUrl, timeoutMs, signal, fetchImpl })
  const installed = inventory?.reaInstall === undefined ? undefined : inventory.reaInstall()
  const pinned = pinnedSkillVersion(lockPath)
  // A newer REA may accept releases the installed one rejects, so the new
  // requirement is judged against every release found on this machine.
  const nodes = inventory?.nodes === undefined ? [] : inventory.nodes()
  const report = {
    checkedAt: new Date().toISOString(),
    registry,
    installed: installed === undefined ? undefined : { version: installed.version, source: installed.source },
    skill: { pinnedVersion: pinned, current: registry.ok === true && sameRelease(pinned, registry.latestVersion) },
    upToDate: registry.ok === true && sameRelease(installed?.version, registry.latestVersion),
  }

  if (registry.ok !== true) {
    return {
      ...report,
      compatibility: {
        verdict: 'unknown',
        blockers: [],
        advisories: [`The npm registry could not be reached (${registry.error}); no compatibility verdict was invented.`],
      },
      hints: ['Check network access to registry.npmjs.org and retry the update check.'],
    }
  }

  const range = registry.enginesNode
  // A matched clause is definitive even when another clause is unsupported; an
  // unmatched range that contains an unsupported clause leaves the requirement
  // unknown rather than falsely incompatible.
  const matched = range === undefined ? [] : nodes.filter((node) => satisfies(node.version, range) === true)
  const hasUnknownClause = range !== undefined && matched.length === 0 && nodes.some((node) => satisfies(node.version, range) === undefined)
  const satisfiable = range === undefined ? [] : matched.map((node) => node.version)
  const rangeKnown = range === undefined || matched.length > 0 || hasUnknownClause === false
  const blockers = []
  const advisories = []

  if (rangeKnown && range !== undefined && satisfiable.length === 0) {
    blockers.push(`REA ${registry.latestVersion} requires Node ${range}, and none of the releases found here satisfies it (${nodes.map((node) => node.version).join(', ') || 'none found'}).`)
  }
  if (hasUnknownClause) {
    advisories.push(`Node range ${range} contains a clause this check does not evaluate, and no release matched the rest; the runtime requirement stays unknown.`)
  }
  if (report.skill.current === false) {
    advisories.push(`The bundled skill is pinned to REA ${pinned ?? 'unknown'} while ${registry.latestVersion} is published; run \`node scripts/sync-skill.mjs <rea-agents>\` to re-vendor it after updating.`)
  }
  if (report.upToDate === false && installed !== undefined) {
    advisories.push(`Installed REA is ${installed.version}; ${registry.latestVersion} is available.`)
  }
  if (installed === undefined) {
    advisories.push(`No local REA install was found; install ${registry.latestVersion} with \`npm install -g ${REA_NPM_NAME}\`.`)
  }
  advisories.push('The stdio entry (`scripts/rea.mjs` + `mcp`) and the doctor subcommands this bundle calls are assumed unchanged; after updating, run `rea_status` to verify them.')

  const verdict = blockers.length > 0 ? 'incompatible' : 'compatible'
  const hints = []
  if (report.upToDate === false) {
    hints.push(`Update REA: \`npm install -g ${REA_NPM_NAME}@${registry.latestVersion}\`, then restart the \`dsh-rea-mcp\` row.`)
  }
  if (blockers.length > 0) hints.push(...blockers.map((blocker) => `Resolve before updating: ${blocker}`))
  if (report.skill.current === false) hints.push('Refresh the vendored skill with scripts/sync-skill.mjs so its guidance matches the release you run.')

  return {
    ...report,
    runtime: {
      range,
      rangeKnown,
      satisfying: satisfiable,
      found: nodes.map((node) => ({ version: node.version, supported: node.supported, path: node.path })),
    },
    compatibility: { verdict, blockers, advisories },
    hints,
  }
}

/**
 * The tool/route entry point: builds the runtime inventory from the row config
 * and runs the registry check.
 */
export async function collectUpdateCheck(config = {}, options = {}) {
  const inventory = options.inventory ?? new RuntimeInventory(config.nodePath === undefined ? {} : { env: { ...process.env, REA_NODE: config.nodePath } })
  return await checkReaUpdate({
    inventory,
    lockPath: config.skillLockPath,
    fetchImpl: options.fetchImpl,
    registryUrl: options.registryUrl ?? config.registryUrl,
    timeoutMs: options.timeoutMs ?? config.updateTimeoutMs,
    signal: options.signal,
  })
}
